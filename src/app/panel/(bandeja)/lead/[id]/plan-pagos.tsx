import type { Cobro } from "@/lib/cobros";
import { formatoImporte } from "@/lib/cobros-util";

const fecha = (v: string | null) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" }) : "por fijar");

// Plan de pagos de la persona: cada cobro con su fecha y un botón para marcarlo. Si no hay plan, el formulario para crearlo.
export function PlanPagos({ id, cobros, volverA }: { id: string; cobros: Cobro[]; volverA?: "cobros" }) {
  const accion = `/panel/lead/${id}/cobros`;
  const hoy = new Date().toISOString().slice(0, 10);
  return (
    <div id="cobros">
      {cobros.length === 0 ? (
        <form method="post" action={accion} className="formulario-seg" style={{ display: "grid", gap: 10 }}>
          <input type="hidden" name="accion" value="crear" />
          <p className="dim">Crea el plan: reserva, cuotas mensuales y el resto el día de la formación. Si dejas «A plazos» vacío, la mitad del total se paga en cuotas.</p>
          <label>Total <input name="total" inputMode="decimal" placeholder="2500" required /></label>
          <label>Moneda <select name="moneda" defaultValue="EUR"><option value="EUR">Euros (€)</option><option value="USD">Dólares ($)</option></select></label>
          <label>Reserva <input name="reserva" inputMode="decimal" placeholder="100" /></label>
          <label>Fecha de la reserva <input name="reserva_vence" type="date" /></label>
          <label><input type="checkbox" name="reserva_pagada" value="1" /> La reserva ya está pagada</label>
          <label>A plazos antes de la formación (incluye la reserva) <input name="a_plazos" inputMode="decimal" placeholder="1250" /></label>
          <label>Número de cuotas <input name="cuotas" type="number" min="1" max="36" placeholder="8" /></label>
          <label>Fecha de la primera cuota <input name="primera_cuota" type="date" /></label>
          <label>Último día de la formación (fecha del resto) <input name="formacion" type="date" /></label>
          <button type="submit" className="secundario">Crear plan de pagos</button>
        </form>
      ) : (
        <>
          <div className="tabla-scroll">
            <table className="estadisticas">
              <thead><tr><th scope="col">Concepto</th><th>Vence</th><th>Importe</th><th>Estado</th><th></th></tr></thead>
              <tbody>
                {cobros.map((c) => {
                  const vencido = c.estado === "pendiente" && c.vence !== null && c.vence < hoy;
                  return (
                    <tr key={c.id}>
                      <td>{c.concepto}</td>
                      <td>{fecha(c.vence)}</td>
                      <td>{formatoImporte(c.importe_cents, c.moneda)}</td>
                      <td>{c.estado === "pagado" ? "✅ Cobrado" : c.estado === "cancelado" ? "Cancelado" : vencido ? "⚠️ Vencido" : "Pendiente"}</td>
                      <td>
                        <form method="post" action={accion}>
                          <input type="hidden" name="cobro" value={c.id} />
                          {volverA && <input type="hidden" name="volver_a" value={volverA} />}
                          {c.estado === "pagado" ? (
                            <button type="submit" name="accion" value="pendiente" className="secundario">Deshacer</button>
                          ) : (
                            <button type="submit" name="accion" value="pagado" className="secundario">Marcar cobrado</button>
                          )}
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <form method="post" action={accion} style={{ marginTop: 10 }}>
            {volverA && <input type="hidden" name="volver_a" value={volverA} />}
            <button type="submit" name="accion" value="borrar" className="secundario">Borrar el plan entero</button>
          </form>
        </>
      )}
    </div>
  );
}
