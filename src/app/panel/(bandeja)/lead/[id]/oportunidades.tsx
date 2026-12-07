import { ESTADOS_OP, NOMBRE_ESTADO_OP, NOMBRE_PRODUCTO_OP, PRODUCTOS_OP } from "@/lib/oportunidades-util";
import { formatoImporte } from "@/lib/cobros-util";

export type Oportunidad = {
  id: string;
  producto: keyof typeof NOMBRE_PRODUCTO_OP;
  estado: keyof typeof NOMBRE_ESTADO_OP;
  prob_reserva: number | null;
  prob_venta: number | null;
  decide_at: string | null;
  fechas: string | null;
  importe_cents: number | null;
  moneda: string;
  nota: string | null;
};

const fecha = (v: string | null) => (v ? new Date(`${v}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" }) : "—");

function Formulario({ id, o }: { id: string; o?: Oportunidad }) {
  return (
    <form method="post" action={`/panel/lead/${id}/oportunidad`} className="formulario-seg" style={{ display: "grid", gap: 8 }}>
      <input type="hidden" name="accion" value="guardar" />
      {o && <input type="hidden" name="oportunidad" value={o.id} />}
      <label>Producto
        <select name="producto" defaultValue={o?.producto ?? "presencial"}>
          {PRODUCTOS_OP.map((p) => <option key={p} value={p}>{NOMBRE_PRODUCTO_OP[p]}</option>)}
        </select>
      </label>
      <label>Estado
        <select name="estado" defaultValue={o?.estado ?? "interesada"}>
          {ESTADOS_OP.map((e) => <option key={e} value={e}>{NOMBRE_ESTADO_OP[e]}</option>)}
        </select>
      </label>
      <label>Probabilidad de reservar (%) <input name="prob_reserva" inputMode="numeric" defaultValue={o?.prob_reserva ?? ""} placeholder="65" /></label>
      <label>Probabilidad de que acabe comprando (%) <input name="prob_venta" inputMode="numeric" defaultValue={o?.prob_venta ?? ""} placeholder="50" /></label>
      <label>Decide para el día <input name="decide_at" type="date" defaultValue={o?.decide_at ?? ""} /></label>
      <label>Fechas previstas <input name="fechas" defaultValue={o?.fechas ?? ""} maxLength={200} placeholder="13-15 nov 2027" /></label>
      <label>Importe <input name="importe" inputMode="decimal" defaultValue={o?.importe_cents ? String(o.importe_cents / 100).replace(".", ",") : ""} placeholder="2500" /></label>
      <label>Moneda
        <select name="moneda" defaultValue={o?.moneda ?? "EUR"}><option value="EUR">Euros (€)</option><option value="USD">Dólares ($)</option></select>
      </label>
      <label>Notas y datos <textarea name="nota" rows={6} defaultValue={o?.nota ?? ""} maxLength={6000} /></label>
      <button type="submit" className="secundario">{o ? "Guardar cambios" : "Añadir siguiente venta"}</button>
    </form>
  );
}

// Siguientes ventas de la persona: lo que quiere comprar después (o ya compró), con su probabilidad y sus notas.
export function Oportunidades({ id, lista }: { id: string; lista: Oportunidad[] }) {
  return (
    <div id="siguiente-venta">
      {lista.length === 0 && <p className="vacio">Todavía no hay ninguna siguiente venta apuntada.</p>}
      {lista.map((o) => (
        <div key={o.id} className="bloque">
          <h3>{NOMBRE_PRODUCTO_OP[o.producto]} · {NOMBRE_ESTADO_OP[o.estado]}</h3>
          <dl className="datos">
            <div><dt>Probabilidad de reservar</dt><dd>{o.prob_reserva !== null ? `${o.prob_reserva} %` : "—"}</dd></div>
            <div><dt>Probabilidad de que acabe comprando</dt><dd>{o.prob_venta !== null ? `${o.prob_venta} %` : "—"}</dd></div>
            <div><dt>Decide para el día</dt><dd>{fecha(o.decide_at)}</dd></div>
            <div><dt>Fechas previstas</dt><dd>{o.fechas ?? "—"}</dd></div>
            <div><dt>Importe</dt><dd>{o.importe_cents ? formatoImporte(o.importe_cents, o.moneda) : "—"}</dd></div>
          </dl>
          {o.nota && <p style={{ whiteSpace: "pre-wrap" }}>{o.nota}</p>}
          <details className="desplegable">
            <summary>Editar</summary>
            <Formulario id={id} o={o} />
            <form method="post" action={`/panel/lead/${id}/oportunidad`} style={{ marginTop: 8 }}>
              <input type="hidden" name="accion" value="borrar" />
              <input type="hidden" name="oportunidad" value={o.id} />
              <button type="submit" className="secundario">Borrar</button>
            </form>
          </details>
        </div>
      ))}
      <details className="desplegable">
        <summary>Añadir una siguiente venta</summary>
        <Formulario id={id} />
      </details>
    </div>
  );
}
