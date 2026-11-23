import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { urlPanel } from "@/lib/config";
import { sql } from "@/lib/db";
import { diasCompletosOcupados, type EventoCalendario, type Ocupado } from "@/lib/disponibilidad";
import { registrarError } from "@/lib/errores";

// Las direcciones se pueden cambiar por variable de entorno solo para probar en local.
const OAUTH = () => process.env.GOOGLE_OAUTH_BASE ?? "https://oauth2.googleapis.com";
const CUENTAS = () => process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth";
const API = () => process.env.GOOGLE_API_BASE ?? "https://www.googleapis.com";

const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/drive.readonly"];

// Valores de Vercel sin espacios ni saltos de línea sobrantes al principio o al final (error típico al pegar).
const clienteId = () => (process.env.GOOGLE_CLIENT_ID ?? "").trim();
const clienteSecreto = () => (process.env.GOOGLE_CLIENT_SECRET ?? "").trim();

export const redirectUri = () => `${urlPanel()}/api/google/callback`;
export const googleConfigurado = () => Boolean(clienteId() && clienteSecreto() && Buffer.from((process.env.ENCRYPTION_KEY ?? "").trim(), "base64").length >= 32);

// ----- Cifrado del token de refresco -----
// La clave es propia (ENCRYPTION_KEY, 32 bytes en base64) y no depende de ningún secreto de Google, así que
// rotar el secreto de Google no rompe lo guardado. Cada valor lleva el número de la clave con la que se cifró
// (k1, k2...) para poder rotarla: se pone la nueva en ENCRYPTION_KEY y la anterior en ENCRYPTION_KEY_ANTERIOR.
const VERSION_ACTUAL = Number(process.env.ENCRYPTION_KEY_VERSION ?? "1");

function claveVersion(version: number): Buffer {
  const actual = version === VERSION_ACTUAL;
  const bruta = (actual ? process.env.ENCRYPTION_KEY : process.env.ENCRYPTION_KEY_ANTERIOR) ?? "";
  const clave = Buffer.from(bruta.trim(), "base64");
  if (clave.length < 32) throw new Error(actual ? "Falta ENCRYPTION_KEY (32 bytes en base64)" : `Falta ENCRYPTION_KEY_ANTERIOR para la versión k${version}`);
  return clave.subarray(0, 32);
}

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", claveVersion(VERSION_ACTUAL), iv);
  const datos = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [`k${VERSION_ACTUAL}`, ...[iv, c.getAuthTag(), datos].map((b) => b.toString("base64url"))].join(".");
}

export function descifrar(valor: string): string {
  const [v, ...resto] = valor.split(".");
  const [iv, tag, datos] = resto.map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", claveVersion(Number(v.replace(/^k/, ""))), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(datos), d.final()]).toString("utf8");
}

// ----- Inicio de sesión -----
export function urlAutorizacion(estado: string): string {
  const p = new URLSearchParams({
    client_id: clienteId(),
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state: estado,
  });
  return `${CUENTAS()}?${p}`;
}

async function pedirToken(cuerpo: Record<string, string>) {
  const r = await fetch(`${OAUTH()}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clienteId(), client_secret: clienteSecreto(), ...cuerpo }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) {
    // Google explica el motivo con un código corto (invalid_client, redirect_uri_mismatch...). No incluye secretos.
    const j = (await r.json().catch(() => null)) as { error?: string; error_description?: string } | null;
    throw new Error(`Google token ${r.status}: ${String(j?.error ?? "sin detalle").slice(0, 60)} ${String(j?.error_description ?? "").slice(0, 120)}`.trim());
  }
  return (await r.json()) as { access_token: string; expires_in: number; refresh_token?: string; id_token?: string };
}

export async function guardarConexion(codigo: string): Promise<{ email: string | null }> {
  const t = await pedirToken({ grant_type: "authorization_code", code: codigo, redirect_uri: redirectUri() });
  if (!t.refresh_token) throw new Error("Google no devolvió permiso permanente");
  let email: string | null = null;
  try {
    const carga = JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    email = typeof carga.email === "string" ? carga.email : null;
  } catch {}
  await sql()`
    insert into setter.google_conexion (id, email, refresh_token_cifrado) values (true, ${email}, ${cifrar(t.refresh_token)})
    on conflict (id) do update set email = excluded.email, refresh_token_cifrado = excluded.refresh_token_cifrado, conectado_at = now()`;
  cache = null;
  return { email };
}

export async function conexion() {
  const [c] = await sql()`select email, calendario_id, conectado_at from setter.google_conexion where id`;
  return (c as { email: string | null; calendario_id: string; conectado_at: Date } | undefined) ?? null;
}

// ----- Llamadas al calendario -----
let cache: { token: string; hasta: number } | null = null;

async function tokenAcceso(): Promise<{ token: string; calendario: string }> {
  const [c] = await sql()`select refresh_token_cifrado, calendario_id from setter.google_conexion where id`;
  if (!c) throw new Error("Google no está conectado");
  if (cache && cache.hasta > Date.now() + 60_000) return { token: cache.token, calendario: c.calendario_id };
  const t = await pedirToken({ grant_type: "refresh_token", refresh_token: descifrar(c.refresh_token_cifrado) });
  cache = { token: t.access_token, hasta: Date.now() + t.expires_in * 1000 };
  return { token: t.access_token, calendario: c.calendario_id };
}

async function api(ruta: string, token: string, cuerpo: unknown) {
  const r = await fetch(`${API()}${ruta}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Google API ${r.status}`);
  return r.json();
}

// Lo que ya tienes ocupado entre dos instantes (incluye lo de Kira citas: es el mismo calendario).
export async function ocupadosEntre(desde: Date, hasta: Date): Promise<Ocupado[]> {
  const { token, calendario } = await tokenAcceso();
  const j = (await api("/calendar/v3/freeBusy", token, {
    timeMin: desde.toISOString(),
    timeMax: hasta.toISOString(),
    timeZone: "Europe/Madrid",
    items: [{ id: calendario }],
  })) as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> };
  const busy = j.calendars?.[calendario]?.busy ?? [];
  const ocupados: Ocupado[] = busy.map((b) => ({ inicio: new Date(b.start), fin: new Date(b.end) }));
  // freeBusy no cuenta los eventos de todo el día marcados como «libres»: se leen aparte y bloquean el día entero.
  try {
    ocupados.push(...diasCompletosOcupados(await eventosEntre(token, calendario, desde, hasta)));
  } catch (e) {
    await registrarError("google", e, { paso: "leer los eventos de todo el día" }).catch(() => undefined);
  }
  return ocupados;
}

async function eventosEntre(token: string, calendario: string, desde: Date, hasta: Date): Promise<EventoCalendario[]> {
  const todos: EventoCalendario[] = [];
  let pagina = "";
  for (let i = 0; i < 4; i++) {
    const q = new URLSearchParams({
      timeMin: desde.toISOString(),
      timeMax: hasta.toISOString(),
      singleEvents: "true",
      maxResults: "250",
      fields: "nextPageToken,items(status,eventType,start,end)",
    });
    if (pagina) q.set("pageToken", pagina);
    const r = await fetch(`${API()}/calendar/v3/calendars/${encodeURIComponent(calendario)}/events?${q}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(`Google API ${r.status} al leer los eventos`);
    const j = (await r.json()) as { items?: EventoCalendario[]; nextPageToken?: string };
    todos.push(...(j.items ?? []));
    if (!j.nextPageToken) break;
    pagina = j.nextPageToken;
  }
  return todos;
}

export async function crearEvento(d: { titulo: string; descripcion: string; inicio: Date; fin: Date; invitado: string; peticion: string; colorId?: string }) {
  const { token, calendario } = await tokenAcceso();
  const j = (await api(
    `/calendar/v3/calendars/${encodeURIComponent(calendario)}/events?conferenceDataVersion=1&sendUpdates=all`,
    token,
    {
      summary: d.titulo,
      ...(d.colorId ? { colorId: d.colorId } : {}),
      description: d.descripcion,
      start: { dateTime: d.inicio.toISOString(), timeZone: "Europe/Madrid" },
      end: { dateTime: d.fin.toISOString(), timeZone: "Europe/Madrid" },
      attendees: [{ email: d.invitado }],
      conferenceData: { createRequest: { requestId: d.peticion, conferenceSolutionKey: { type: "hangoutsMeet" } } },
    },
  )) as { id: string; hangoutLink?: string };
  return { id: j.id, meet: j.hangoutLink ?? null };
}

// Si la reserva no llega a guardarse, se quita el evento para no dejar huecos fantasma en el calendario.
export async function borrarEvento(id: string): Promise<void> {
  const { token, calendario } = await tokenAcceso();
  await fetch(`${API()}/calendar/v3/calendars/${encodeURIComponent(calendario)}/events/${encodeURIComponent(id)}?sendUpdates=all`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000),
  });
}

// ----- Notas de la llamada (Gemini en Meet) -----
// Gemini adjunta al evento un documento «Notas de Gemini» con el resumen y la transcripción. Devuelve su texto o null
// si todavía no existe. Necesita el permiso de lectura de Drive: si Google lo rechaza (403), hay que reconectar Google.
export async function notasDeLlamada(eventoId: string): Promise<string | null> {
  const { token, calendario } = await tokenAcceso();
  const ev = await fetch(`${API()}/calendar/v3/calendars/${encodeURIComponent(calendario)}/events/${encodeURIComponent(eventoId)}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!ev.ok) throw new Error(`Google API ${ev.status}`);
  const j = (await ev.json()) as { attachments?: { fileUrl?: string; title?: string }[] };
  const adjunto = (j.attachments ?? []).find((a) => /docs\.google\.com\/document\/d\//.test(a.fileUrl ?? "") && /gemini|notas/i.test(a.title ?? ""));
  const id = /\/document\/d\/([A-Za-z0-9_-]+)/.exec(adjunto?.fileUrl ?? "")?.[1];
  if (!id) return null;
  const doc = await fetch(`${API()}/drive/v3/files/${id}/export?mimeType=text/plain`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20000),
  });
  if (doc.status === 403) throw new Error("Google API 403: falta el permiso de lectura de Drive. Reconecta Google en Ajustes.");
  if (!doc.ok) throw new Error(`Google API ${doc.status}`);
  const texto = (await doc.text()).trim();
  return texto.length > 200 ? texto : null;
}
