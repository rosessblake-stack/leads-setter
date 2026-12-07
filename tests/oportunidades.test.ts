import { describe, expect, it } from "vitest";
import { leerOportunidad } from "@/lib/oportunidades-util";

const form = (o: Record<string, string>) => (k: string) => (k in o ? o[k] : null);

describe("leerOportunidad", () => {
  it("lee una oportunidad completa", () => {
    const r = leerOportunidad(form({ producto: "presencial", estado: "interesada", prob_reserva: "65", prob_venta: "50 %", decide_at: "2026-12-12", fechas: "13-15 nov 2027", importe: "2500", nota: "Decide el viernes" }));
    expect(r).toEqual({
      ok: true,
      valor: { producto: "presencial", estado: "interesada", prob_reserva: 65, prob_venta: 50, decide_at: "2026-12-12", fechas: "13-15 nov 2027", importe_cents: 250000, moneda: "EUR", nota: "Decide el viernes" },
    });
  });
  it("los campos opcionales pueden ir vacíos", () => {
    const r = leerOportunidad(form({ producto: "online", estado: "perdida" }));
    expect(r.ok && r.valor.prob_venta).toBe(null);
    expect(r.ok && r.valor.importe_cents).toBe(null);
  });
  it("rechaza lo que no es válido", () => {
    expect(leerOportunidad(form({ producto: "otro", estado: "interesada" })).ok).toBe(false);
    expect(leerOportunidad(form({ producto: "online", estado: "hola" })).ok).toBe(false);
    expect(leerOportunidad(form({ producto: "online", estado: "interesada", prob_venta: "120" })).ok).toBe(false);
    expect(leerOportunidad(form({ producto: "online", estado: "interesada", prob_venta: "abc" })).ok).toBe(false);
    expect(leerOportunidad(form({ producto: "online", estado: "interesada", decide_at: "2026-13-40" })).ok).toBe(false);
    expect(leerOportunidad(form({ producto: "online", estado: "interesada", importe: "-5" })).ok).toBe(false);
  });
});
