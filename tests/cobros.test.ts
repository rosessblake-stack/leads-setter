import { describe, expect, it } from "vitest";
import { formatoImporte, generarPlan, sumarMeses, totalesPorMoneda } from "@/lib/cobros-util";

const base = {
  moneda: "EUR" as const,
  reservaVence: "2026-12-15",
  reservaPagada: false,
  cuotas: 8,
  primeraCuota: "2027-01-01",
  formacion: null,
};

describe("generarPlan", () => {
  it("Elismar: 100 € de reserva, 8 cuotas de 143,75 € y 1.250 € el día de la formación", () => {
    const r = generarPlan({ ...base, totalCents: 250000, reservaCents: 10000, aPlazosCents: 125000 });
    if (!r.ok) throw new Error(r.error);
    expect(r.cobros).toHaveLength(10);
    expect(r.cobros[0]).toMatchObject({ concepto: "Reserva", importe_cents: 10000, vence: "2026-12-15", pagado: false });
    expect(r.cobros[1]).toMatchObject({ concepto: "Cuota 1 de 8", importe_cents: 14375, vence: "2027-01-01" });
    expect(r.cobros[8]).toMatchObject({ concepto: "Cuota 8 de 8", importe_cents: 14375, vence: "2027-08-01" });
    expect(r.cobros[9]).toMatchObject({ concepto: "Resto el día de la formación", importe_cents: 125000, vence: null });
    expect(r.cobros.reduce((s, c) => s + c.importe_cents, 0)).toBe(250000);
  });

  it("Auri: reserva pagada, 4 cuotas de 287,50 € de enero a abril", () => {
    const r = generarPlan({ ...base, totalCents: 250000, reservaCents: 10000, reservaPagada: true, aPlazosCents: 125000, cuotas: 4, formacion: "2027-04-05" });
    if (!r.ok) throw new Error(r.error);
    expect(r.cobros[0].pagado).toBe(true);
    expect(r.cobros.slice(1, 5).map((c) => [c.importe_cents, c.vence])).toEqual([
      [28750, "2027-01-01"],
      [28750, "2027-02-01"],
      [28750, "2027-03-01"],
      [28750, "2027-04-01"],
    ]);
    expect(r.cobros[5]).toMatchObject({ importe_cents: 125000, vence: "2027-04-05" });
  });

  it("los céntimos que sobran van a la última cuota y la suma siempre cuadra", () => {
    const r = generarPlan({ ...base, totalCents: 100000, reservaCents: 0, aPlazosCents: 100000, cuotas: 3 });
    if (!r.ok) throw new Error(r.error);
    expect(r.cobros.map((c) => c.importe_cents)).toEqual([33333, 33333, 33334]);
  });

  it("rechaza importes imposibles", () => {
    expect(generarPlan({ ...base, totalCents: 0, reservaCents: 0, aPlazosCents: 0 }).ok).toBe(false);
    expect(generarPlan({ ...base, totalCents: 1000, reservaCents: 2000, aPlazosCents: 500 }).ok).toBe(false);
    expect(generarPlan({ ...base, totalCents: 1000, reservaCents: 0, aPlazosCents: 2000 }).ok).toBe(false);
    expect(generarPlan({ ...base, totalCents: 250000, reservaCents: 10000, aPlazosCents: 125000, cuotas: 0 }).ok).toBe(false);
    expect(generarPlan({ ...base, totalCents: 250000, reservaCents: 10000, aPlazosCents: 125000, primeraCuota: "2027-13-40" }).ok).toBe(false);
  });

  it("si todo se paga a plazos no hay resto", () => {
    const r = generarPlan({ ...base, totalCents: 120000, reservaCents: 20000, aPlazosCents: 120000, cuotas: 2 });
    if (!r.ok) throw new Error(r.error);
    expect(r.cobros.map((c) => c.concepto)).toEqual(["Reserva", "Cuota 1 de 2", "Cuota 2 de 2"]);
  });
});

describe("sumarMeses", () => {
  it("no se pasa del último día del mes", () => {
    expect(sumarMeses("2027-01-31", 1)).toBe("2027-02-28");
    expect(sumarMeses("2027-11-15", 3)).toBe("2028-02-15");
  });
});

describe("totalesPorMoneda y formato", () => {
  it("separa euros y dólares y no cuenta lo cancelado", () => {
    const t = totalesPorMoneda([
      { importe_cents: 10000, moneda: "EUR", estado: "pagado", vence: "2026-12-03" },
      { importe_cents: 28750, moneda: "EUR", estado: "pendiente", vence: "2999-01-01" },
      { importe_cents: 50000, moneda: "USD", estado: "pendiente", vence: "2000-01-01" },
      { importe_cents: 99999, moneda: "EUR", estado: "cancelado", vence: null },
    ]);
    expect(t.EUR).toEqual({ comprometido: 38750, cobrado: 10000, pendiente: 28750, vencido: 0 });
    expect(t.USD).toEqual({ comprometido: 50000, cobrado: 0, pendiente: 50000, vencido: 50000 });
  });
  it("da formato en euros y dólares", () => {
    expect(formatoImporte(14375, "EUR")).toBe("143,75 €");
    expect(formatoImporte(100000, "USD")).toBe("1000 $");
  });
});
