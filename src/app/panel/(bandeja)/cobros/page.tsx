import Link from "next/link";
import { intentar, sql } from "@/lib/db";
import { exigirSesion } from "@/lib/panel";
import { formatoImporte, totalesPorMoneda } from "@/lib/cobros-util";
import type { Cobro } from "@/lib/cobros";
import { PlanPagos } from "../lead/[id]/plan-pagos";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const metadata = { title: "Calendario de cobros" };

type Fila = Cobro & { nombre: string };

const MES = (v: string) => new Date(`${v}T12:00:00Z`).toLocaleDateString("es-ES", { month: "long", year: "numeric", timeZone: "Europe/Madrid" });

export default async function Cobros({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await exigirSesion();
  const q = await searchParams;
  const filas = await intentar(async () => {
    const r = await sql()`
      select c.id, c.ficha_id, c.concepto, c.orden, c.importe_cents, c.moneda, to_char(c.vence, 'YYYY-MM-DD') as vence, c.estado, c.pagado_at, p.nombre
      from setter.cobros c join setter.fichas f on f.id = c.ficha_id join setter.personas p on p.id = f.persona_id
      order by c.vence nulls last, c.orden`;
    return r as unknown as Fila[];
  });

  const total = totalesPorMoneda(filas);
  const monedas = Object.keys(total);
  const pendientes = filas.filter((f) => f.estado === "pendiente");

  // Lo que falta por cobrar, mes a mes (y lo que no tiene fecha todavía).
  const porMes = new Map<string, Record<string, number>>();
  for (const f of pendientes) {
    const clave = f.vence ? f.vence.slice(0, 7) : "sin-fecha";
    const m = porMes.get(clave) ?? {};
    m[f.moneda] = (m[f.moneda] ?? 0) + f.importe_cents;
    porMes.set(clave, m);
  }
  const meses = [...porMes.keys()].sort((a, b) => (a === "sin-fecha" ? 1 : b === "sin-fecha" ? -1 : a.localeCompare(b)));

  // Por persona, con su plan.
  const personas = new Map<string, { nombre: string; cobros: Cobro[] }>();
  for (const f of filas) {
    const p = personas.get(f.ficha_id) ?? { nombre: f.nombre, cobros: [] };
    p.cobros.push(f);
    personas.set(f.ficha_id, p);
  }

  return (
    <main className="pantalla panel">
      <h1>Calendario de cobros</h1>
      {q.error && <p className="aviso" role="status">{q.error.slice(0, 200)}</p>}
      {filas.length === 0 ? (
        <p className="vacio">Todavía no hay ningún plan de pagos. Crea uno desde la ficha de una persona, en «Plan de pagos».</p>
      ) : (
        <>
          <section className="bloque">
            <h2>Resumen</h2>
            <div className="tabla-scroll">
              <table className="estadisticas">
                <thead><tr><th>Moneda</th><th>Comprometido</th><th>Cobrado</th><th>Falta cobrar</th><th>Vencido</th></tr></thead>
                <tbody>
                  {monedas.map((m) => (
                    <tr key={m}>
                      <td>{m === "EUR" ? "Euros" : "Dólares"}</td>
                      <td>{formatoImporte(total[m].comprometido, m)}</td>
                      <td>{formatoImporte(total[m].cobrado, m)}</td>
                      <td>{formatoImporte(total[m].pendiente, m)}</td>
                      <td>{total[m].vencido ? `⚠️ ${formatoImporte(total[m].vencido, m)}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bloque">
            <h2>Lo que falta por cobrar, mes a mes</h2>
            {meses.length === 0 ? (
              <p className="vacio">No queda nada pendiente.</p>
            ) : (
              <div className="tabla-scroll">
                <table className="estadisticas">
                  <thead><tr><th>Mes</th><th>Importe</th></tr></thead>
                  <tbody>
                    {meses.map((k) => (
                      <tr key={k}>
                        <td>{k === "sin-fecha" ? "Sin fecha todavía" : MES(`${k}-01`)}</td>
                        <td>{Object.entries(porMes.get(k) ?? {}).map(([m, c]) => formatoImporte(c, m)).join(" + ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bloque">
            <h2>Por persona</h2>
            {[...personas.entries()].map(([ficha, p]) => (
              <div key={ficha} style={{ marginBottom: 24 }}>
                <h3><Link href={`/panel/lead/${ficha}#plan-de-pagos`}>{p.nombre}</Link></h3>
                <PlanPagos id={ficha} cobros={p.cobros} volverA="cobros" />
              </div>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
