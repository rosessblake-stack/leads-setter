import { sql } from "@/lib/db";
import { generarPlan, type EntradaPlan } from "@/lib/cobros-util";

export type Cobro = {
  id: string;
  ficha_id: string;
  concepto: string;
  orden: number;
  importe_cents: number;
  moneda: string;
  vence: string | null;
  estado: "pendiente" | "pagado" | "cancelado";
  pagado_at: Date | null;
};

// Crea el plan de pagos de una ficha. Si ya tenía uno, lo sustituye: se borran los cobros pendientes y se conservan los ya pagados
// (que no se pueden rehacer), y el nuevo plan solo añade lo que falta.
export async function crearPlan(fichaId: string, entrada: EntradaPlan): Promise<{ ok: true; cobros: number } | { ok: false; error: string }> {
  const r = generarPlan(entrada);
  if (!r.ok) return r;
  return sql().begin(async (tx) => {
    const [f] = await tx`select persona_id from setter.fichas where id = ${fichaId}`;
    if (!f) return { ok: false as const, error: "No encontrado." };
    const [pagados] = await tx`select count(*)::int as n from setter.cobros where ficha_id = ${fichaId} and estado = 'pagado'`;
    if ((pagados?.n as number) > 0) {
      return { ok: false as const, error: "Este plan ya tiene cobros pagados: bórralo solo si es un error, o añade los cambios a mano." };
    }
    await tx`delete from setter.cobros where ficha_id = ${fichaId}`;
    for (const c of r.cobros) {
      await tx`
        insert into setter.cobros (ficha_id, concepto, orden, importe_cents, moneda, vence, estado, pagado_at)
        values (${fichaId}, ${c.concepto}, ${c.orden}, ${c.importe_cents}, ${c.moneda}, ${c.vence}, ${c.pagado ? "pagado" : "pendiente"}, ${c.pagado ? new Date() : null})`;
    }
    await tx`insert into setter.eventos (persona_id, tipo, datos) values (${f.persona_id}, 'plan_pagos_creado', ${tx.json({ cobros: r.cobros.length, total_cents: entrada.totalCents, moneda: entrada.moneda })})`;
    return { ok: true as const, cobros: r.cobros.length };
  });
}

export async function marcarCobro(cobroId: string, fichaId: string, estado: "pagado" | "pendiente" | "cancelado"): Promise<boolean> {
  const [c] = await sql()`
    update setter.cobros set estado = ${estado}, pagado_at = ${estado === "pagado" ? new Date() : null}
    where id = ${cobroId} and ficha_id = ${fichaId}
    returning ficha_id, concepto, importe_cents, moneda`;
  if (!c) return false;
  const [p] = await sql()`select persona_id from setter.fichas where id = ${fichaId}`;
  if (p) {
    await sql()`insert into setter.eventos (persona_id, tipo, datos) values (${p.persona_id}, 'cobro_actualizado', ${sql().json({ concepto: c.concepto, estado, importe_cents: c.importe_cents, moneda: c.moneda })})`;
  }
  return true;
}

export async function borrarPlan(fichaId: string): Promise<boolean> {
  const r = await sql()`delete from setter.cobros where ficha_id = ${fichaId} returning id`;
  return r.length > 0;
}

// Cuando entra un pago por Stripe, si coincide en importe y moneda con un cobro pendiente de esa persona, ese cobro se marca como pagado
// (el más próximo en el tiempo). Si no coincide con ninguno, no se toca nada.
export async function conciliarPago(fichaId: string, importeCents: number, moneda: string): Promise<string | null> {
  const [c] = await sql()`
    select id, concepto from setter.cobros
    where ficha_id = ${fichaId} and estado = 'pendiente' and importe_cents = ${importeCents} and moneda = ${moneda.toUpperCase()}
    order by vence nulls last, orden limit 1`;
  if (!c) return null;
  await sql()`update setter.cobros set estado = 'pagado', pagado_at = now() where id = ${c.id}`;
  return c.concepto as string;
}
