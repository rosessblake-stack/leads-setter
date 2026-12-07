import { cookies } from "next/headers";
import { ir } from "@/lib/http";
import { COOKIE_PANEL, sesionValida } from "@/lib/panel";
import { sql } from "@/lib/db";
import { leerOportunidad } from "@/lib/oportunidades-util";
import { registrarError } from "@/lib/errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Siguientes ventas de una persona: crear, actualizar y borrar (formularios POST del panel).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const origen = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origen || !host || new URL(origen).host !== host) return new Response("Origen no permitido", { status: 403 });
  if (!(await sesionValida((await cookies()).get(COOKIE_PANEL)?.value))) return ir("/panel/entrar");

  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response("No encontrado", { status: 404 });

  const datos = await req.formData().catch(() => null);
  const get = (k: string) => (datos ? String(datos.get(k) ?? "") : "");
  const accion = get("accion").trim();
  const oportunidad = get("oportunidad").trim();
  const fallo = (e: string) => ir(`/panel/lead/${id}?error=${encodeURIComponent(e)}#siguiente-venta`);
  const bien = () => ir(`/panel/lead/${id}?guardado=oportunidad#siguiente-venta`);

  try {
    const [f] = await sql()`select persona_id from setter.fichas where id = ${id}`;
    if (!f) return new Response("No encontrado", { status: 404 });

    if (accion === "borrar") {
      if (!UUID.test(oportunidad)) return fallo("Oportunidad no válida.");
      await sql()`delete from setter.oportunidades where id = ${oportunidad} and ficha_id = ${id}`;
      return bien();
    }
    if (accion !== "guardar") return fallo("Acción no válida.");

    const r = leerOportunidad(get);
    if (!r.ok) return fallo(r.error);
    const v = r.valor;
    if (oportunidad !== "") {
      if (!UUID.test(oportunidad)) return fallo("Oportunidad no válida.");
      const [x] = await sql()`
        update setter.oportunidades set producto = ${v.producto}, estado = ${v.estado}, prob_reserva = ${v.prob_reserva}, prob_venta = ${v.prob_venta},
          decide_at = ${v.decide_at}, fechas = ${v.fechas}, importe_cents = ${v.importe_cents}, moneda = ${v.moneda}, nota = ${v.nota}, actualizado_at = now()
        where id = ${oportunidad} and ficha_id = ${id} returning id`;
      if (!x) return new Response("No encontrado", { status: 404 });
    } else {
      await sql()`
        insert into setter.oportunidades (ficha_id, producto, estado, prob_reserva, prob_venta, decide_at, fechas, importe_cents, moneda, nota)
        values (${id}, ${v.producto}, ${v.estado}, ${v.prob_reserva}, ${v.prob_venta}, ${v.decide_at}, ${v.fechas}, ${v.importe_cents}, ${v.moneda}, ${v.nota})`;
    }
    await sql()`insert into setter.eventos (persona_id, tipo, datos) values (${f.persona_id}, 'oportunidad_guardada', ${sql().json({ producto: v.producto, estado: v.estado, prob_venta: v.prob_venta })})`;
    return bien();
  } catch (e) {
    await registrarError("panel", e, { paso: "siguiente venta", accion, ficha: id });
    return fallo("No se pudo guardar. Inténtalo de nuevo.");
  }
}
