import { cookies } from "next/headers";
import { ir } from "@/lib/http";
import { COOKIE_PANEL, sesionValida } from "@/lib/panel";
import { borrarPlan, crearPlan, marcarCobro } from "@/lib/cobros";
import { fechaValida, type Moneda } from "@/lib/cobros-util";
import { aCentimos } from "@/lib/seguimiento-util";
import { registrarError } from "@/lib/errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Acciones del calendario de cobros de una persona: crear su plan, marcar un cobro como pagado (o deshacerlo) y borrar el plan.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const origen = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origen || !host || new URL(origen).host !== host) return new Response("Origen no permitido", { status: 403 });
  if (!(await sesionValida((await cookies()).get(COOKIE_PANEL)?.value))) return ir("/panel/entrar");

  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response("No encontrado", { status: 404 });

  const datos = await req.formData().catch(() => null);
  const get = (k: string) => (datos ? String(datos.get(k) ?? "").trim() : "");
  const accion = get("accion");
  const vuelta = get("volver_a") === "cobros" ? "/panel/cobros" : `/panel/lead/${id}`;
  const fallo = (e: string) => ir(`${vuelta}?error=${encodeURIComponent(e)}${vuelta.startsWith("/panel/lead") ? "#cobros" : ""}`);
  const bien = () => ir(`${vuelta}${vuelta.startsWith("/panel/lead") ? "?guardado=cobros#cobros" : ""}`);

  try {
    if (accion === "crear") {
      const total = aCentimos(get("total"));
      const reserva = get("reserva") === "" ? 0 : aCentimos(get("reserva"));
      const aPlazos = get("a_plazos") === "" ? null : aCentimos(get("a_plazos"));
      if (total === null || Number.isNaN(total) || reserva === null || Number.isNaN(reserva) || Number.isNaN(aPlazos)) return fallo("Los importes no son válidos.");
      const moneda = get("moneda") === "USD" ? "USD" : "EUR";
      const cuotas = Number(get("cuotas") || 0);
      const primera = get("primera_cuota");
      const reservaVence = get("reserva_vence");
      const formacion = get("formacion");
      const r = await crearPlan(id, {
        totalCents: total,
        moneda: moneda as Moneda,
        reservaCents: reserva,
        reservaVence: fechaValida(reservaVence) ? reservaVence : null,
        reservaPagada: get("reserva_pagada") === "1",
        // Por defecto, la mitad del total se paga a plazos y la otra mitad el día de la formación.
        aPlazosCents: aPlazos ?? Math.round(total / 2),
        cuotas,
        primeraCuota: primera,
        formacion: fechaValida(formacion) ? formacion : null,
      });
      if (!r.ok) return fallo(r.error);
      return bien();
    }
    if (accion === "pagado" || accion === "pendiente" || accion === "cancelado") {
      const cobro = get("cobro");
      if (!UUID.test(cobro)) return fallo("Cobro no válido.");
      if (!(await marcarCobro(cobro, id, accion))) return new Response("No encontrado", { status: 404 });
      return bien();
    }
    if (accion === "borrar") {
      await borrarPlan(id);
      return bien();
    }
    return fallo("Acción no válida.");
  } catch (e) {
    await registrarError("panel", e, { paso: "calendario de cobros", accion, ficha: id });
    return fallo("No se pudo guardar. Inténtalo de nuevo.");
  }
}
