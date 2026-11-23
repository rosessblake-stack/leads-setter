import { describe, expect, it } from "vitest";
import { REGLAS, diasCompletosOcupados, huecosDelDia, madridAUtc } from "@/lib/disponibilidad";

describe("eventos de todo el día", () => {
  it("bloquean cada día del evento (la fecha final no se incluye)", () => {
    const o = diasCompletosOcupados([{ start: { date: "2026-11-21" }, end: { date: "2026-11-24" } }]);
    expect(o).toHaveLength(1);
    expect(o[0].inicio.toISOString()).toBe(madridAUtc(2026, 11, 21, 0, 0).toISOString());
    expect(o[0].fin.toISOString()).toBe(madridAUtc(2026, 11, 24, 0, 0).toISOString());
  });
  it("un día suelto, sin fecha final, ocupa 24 h", () => {
    const o = diasCompletosOcupados([{ start: { date: "2026-11-23" } }]);
    expect(o[0].fin.getTime() - o[0].inicio.getTime()).toBe(24 * 3600_000);
  });
  it("ignora cumpleaños, lugares de trabajo, cancelados y los eventos con hora", () => {
    expect(
      diasCompletosOcupados([
        { start: { date: "2026-11-23" }, end: { date: "2026-11-24" }, eventType: "birthday" },
        { start: { date: "2026-11-23" }, end: { date: "2026-11-24" }, eventType: "workingLocation" },
        { start: { date: "2026-11-23" }, end: { date: "2026-11-24" }, status: "cancelled" },
        { start: { dateTime: "2026-11-23T10:00:00+01:00" }, end: { dateTime: "2026-11-23T11:00:00+01:00" } },
      ]),
    ).toEqual([]);
  });
  it("con la formación de todo el día no queda ningún hueco para llamadas ese día, y al siguiente sí", () => {
    const ocupados = diasCompletosOcupados([{ start: { date: "2026-11-23" }, end: { date: "2026-11-24" } }]);
    const desde = madridAUtc(2026, 11, 20, 9, 0);
    expect(huecosDelDia(2026, 11, 23, "asesoria", ocupados, desde)).toEqual([]);
    expect(huecosDelDia(2026, 11, 24, "asesoria", ocupados, desde).length).toBeGreaterThan(0);
    expect(REGLAS.horaInicio).toBeLessThan(REGLAS.horaFin);
  });
});
