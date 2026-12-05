// Plan de pagos de una formación: reserva + cuotas mensuales + resto. Funciones puras (sin base de datos).

export type Moneda = "EUR" | "USD";
export type Estado = "pendiente" | "pagado" | "cancelado";

export type CobroNuevo = {
  concepto: string;
  orden: number;
  importe_cents: number;
  moneda: Moneda;
  vence: string | null; // AAAA-MM-DD
  pagado: boolean;
};

export type EntradaPlan = {
  totalCents: number;
  moneda: Moneda;
  reservaCents: number;
  reservaVence: string | null; // AAAA-MM-DD
  reservaPagada: boolean;
  // Parte del total que se paga a plazos antes de la formación (incluida la reserva). El resto va el día de la formación.
  aPlazosCents: number;
  cuotas: number;
  primeraCuota: string; // AAAA-MM-DD; las siguientes caen el mismo día de los meses siguientes
  formacion: string | null; // AAAA-MM-DD del último día de la formación (fecha del resto)
  conceptoResto?: string;
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function fechaValida(s: string | null | undefined): s is string {
  if (!s || !FECHA.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Suma n meses a una fecha AAAA-MM-DD, sin pasarse del último día del mes.
export function sumarMeses(fecha: string, n: number): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const año = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(año, mes, 0)).getUTCDate();
  return `${año}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

export function generarPlan(e: EntradaPlan): { ok: true; cobros: CobroNuevo[] } | { ok: false; error: string } {
  const enteros = [e.totalCents, e.reservaCents, e.aPlazosCents, e.cuotas];
  if (enteros.some((n) => !Number.isInteger(n) || n < 0)) return { ok: false, error: "Los importes no son válidos." };
  if (e.totalCents <= 0) return { ok: false, error: "El total tiene que ser mayor que cero." };
  if (e.reservaCents > e.aPlazosCents) return { ok: false, error: "La reserva no puede ser mayor que la parte a plazos." };
  if (e.aPlazosCents > e.totalCents) return { ok: false, error: "La parte a plazos no puede superar el total." };
  const paraCuotas = e.aPlazosCents - e.reservaCents;
  if (paraCuotas > 0 && (e.cuotas < 1 || e.cuotas > 36)) return { ok: false, error: "El número de cuotas tiene que estar entre 1 y 36." };
  if (paraCuotas > 0 && !fechaValida(e.primeraCuota)) return { ok: false, error: "La fecha de la primera cuota no es válida." };
  if (e.reservaVence && !fechaValida(e.reservaVence)) return { ok: false, error: "La fecha de la reserva no es válida." };
  if (e.formacion && !fechaValida(e.formacion)) return { ok: false, error: "La fecha de la formación no es válida." };

  const cobros: CobroNuevo[] = [];
  let orden = 0;
  if (e.reservaCents > 0) {
    cobros.push({ concepto: "Reserva", orden: orden++, importe_cents: e.reservaCents, moneda: e.moneda, vence: e.reservaVence, pagado: e.reservaPagada });
  }
  if (paraCuotas > 0) {
    const base = Math.floor(paraCuotas / e.cuotas);
    const sobra = paraCuotas - base * e.cuotas; // los céntimos que sobran van a la última cuota
    for (let i = 0; i < e.cuotas; i++) {
      cobros.push({
        concepto: `Cuota ${i + 1} de ${e.cuotas}`,
        orden: orden++,
        importe_cents: base + (i === e.cuotas - 1 ? sobra : 0),
        moneda: e.moneda,
        vence: sumarMeses(e.primeraCuota, i),
        pagado: false,
      });
    }
  }
  const resto = e.totalCents - e.aPlazosCents;
  if (resto > 0) {
    cobros.push({ concepto: e.conceptoResto ?? "Resto el día de la formación", orden: orden++, importe_cents: resto, moneda: e.moneda, vence: e.formacion, pagado: false });
  }
  return { ok: true, cobros };
}

export type FilaCobro = { importe_cents: number; moneda: string; estado: string; vence: string | null };

// Totales por moneda: lo comprometido (sin contar lo cancelado), lo cobrado y lo que falta.
export function totalesPorMoneda(filas: FilaCobro[]): Record<string, { comprometido: number; cobrado: number; pendiente: number; vencido: number }> {
  const hoy = new Date().toISOString().slice(0, 10);
  const t: Record<string, { comprometido: number; cobrado: number; pendiente: number; vencido: number }> = {};
  for (const f of filas) {
    if (f.estado === "cancelado") continue;
    const x = (t[f.moneda] ??= { comprometido: 0, cobrado: 0, pendiente: 0, vencido: 0 });
    x.comprometido += f.importe_cents;
    if (f.estado === "pagado") x.cobrado += f.importe_cents;
    else {
      x.pendiente += f.importe_cents;
      if (f.vence && f.vence < hoy) x.vencido += f.importe_cents;
    }
  }
  return t;
}

export const formatoImporte = (cents: number, moneda: string) =>
  `${(cents / 100).toLocaleString("es-ES", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })} ${moneda === "EUR" ? "€" : moneda === "USD" ? "$" : moneda}`;
