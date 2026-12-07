import { aCentimos } from "@/lib/seguimiento-util";
import { fechaValida } from "@/lib/cobros-util";

export const PRODUCTOS_OP = ["presencial", "online", "asesoria"] as const;
export const ESTADOS_OP = ["interesada", "pre_reservada", "vendida", "perdida"] as const;
export type ProductoOp = (typeof PRODUCTOS_OP)[number];
export type EstadoOp = (typeof ESTADOS_OP)[number];

export const NOMBRE_PRODUCTO_OP: Record<ProductoOp, string> = { presencial: "Formación presencial", online: "Curso online", asesoria: "Asesoría 1:1" };
export const NOMBRE_ESTADO_OP: Record<EstadoOp, string> = { interesada: "Interesada", pre_reservada: "Pre-reservada", vendida: "Vendida", perdida: "Perdida" };

export type OportunidadForm = {
  producto: ProductoOp;
  estado: EstadoOp;
  prob_reserva: number | null;
  prob_venta: number | null;
  decide_at: string | null;
  fechas: string | null;
  importe_cents: number | null;
  moneda: "EUR" | "USD";
  nota: string | null;
};

const texto = (v: string | null | undefined) => (v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, " ").trim();

function porcentaje(v: string): number | null | "mal" {
  if (v === "") return null;
  const n = Number(v.replace("%", "").replace(",", "."));
  return Number.isInteger(n) && n >= 0 && n <= 100 ? n : "mal";
}

// Lee y valida el formulario de una siguiente venta.
export function leerOportunidad(get: (k: string) => string | null): { ok: true; valor: OportunidadForm } | { ok: false; error: string } {
  const producto = texto(get("producto"));
  const estado = texto(get("estado"));
  if (!(PRODUCTOS_OP as readonly string[]).includes(producto)) return { ok: false, error: "El producto no es válido." };
  if (!(ESTADOS_OP as readonly string[]).includes(estado)) return { ok: false, error: "El estado no es válido." };
  const pr = porcentaje(texto(get("prob_reserva")));
  const pv = porcentaje(texto(get("prob_venta")));
  if (pr === "mal" || pv === "mal") return { ok: false, error: "Los porcentajes tienen que ser números enteros de 0 a 100." };
  const decide = texto(get("decide_at"));
  if (decide !== "" && !fechaValida(decide)) return { ok: false, error: "La fecha de decisión no es válida." };
  const bruto = texto(get("importe"));
  const importe = bruto === "" ? null : aCentimos(bruto);
  if (importe !== null && (Number.isNaN(importe) || importe <= 0)) return { ok: false, error: "El importe no es válido." };
  const fechas = texto(get("fechas")).slice(0, 200);
  const nota = texto(get("nota")).slice(0, 6000);
  return {
    ok: true,
    valor: {
      producto: producto as ProductoOp,
      estado: estado as EstadoOp,
      prob_reserva: pr,
      prob_venta: pv,
      decide_at: decide === "" ? null : decide,
      fechas: fechas === "" ? null : fechas,
      importe_cents: importe,
      moneda: texto(get("moneda")) === "USD" ? "USD" : "EUR",
      nota: nota === "" ? null : nota,
    },
  };
}
