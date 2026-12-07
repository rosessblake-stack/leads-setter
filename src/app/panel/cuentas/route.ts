import { cookies } from "next/headers";
import { intentar, sql } from "@/lib/db";
import { COOKIE_PANEL, sesionValida } from "@/lib/panel";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Números de la barra lateral del panel (solo contadores, sin datos de personas).
export async function GET() {
  if (!(await sesionValida((await cookies()).get(COOKIE_PANEL)?.value))) return Response.json({ ok: false }, { status: 401 });
  try {
    const [c] = await intentar(
      () => sql()`
        select
          count(*)::int as todos,
          count(*) filter (where fi.origen = 'sistema' and fi.fase = 'nuevo' and fi.propuesta_estado in ('pendiente', 'no_enviada', 'incierto') and f.creado_at < now() - interval '24 hours'
                             and not exists (select 1 from setter.eventos z where z.persona_id = fi.persona_id and z.tipo = 'seguimiento_guia_lanzado'))::int as sin_contactar,
          count(*) filter (where fi.origen = 'sistema' and fi.propuesta_estado in ('pendiente', 'no_enviada', 'incierto') and fi.fase not in ('vendido', 'no_vendido', 'descartado')
                             and not exists (select 1 from setter.eventos z where z.persona_id = fi.persona_id and z.tipo = 'propuesta_omitida' and z.datos ->> 'motivo' = 'campaña con su propio seguimiento'))::int as por_enviar,
          count(*) filter (where fi.origen = 'sistema' and fi.reserva_at is null and f.ruta is distinct from 'asesoria' and fi.propuesta_estado in ('enviada', 'manual')
                             and fi.fase not in ('vendido', 'no_vendido', 'descartado'))::int as sin_agendar,
          count(*) filter (where fi.reserva_at is not null and fi.fase not in ('vendido', 'no_vendido', 'descartado'))::int as agendadas,
          count(*) filter (where exists (select 1 from setter.oportunidades op where op.ficha_id = fi.id and op.producto = 'presencial' and op.estado in ('interesada', 'pre_reservada')))::int as interesados,
          count(*) filter (where fi.cierre_posible_nota ilike 'Pre-reservado%' and fi.fase not in ('vendido', 'no_vendido', 'descartado'))::int as pre_reservados,
          count(*) filter (where fi.origen = 'sistema' and fi.fase = 'vendido')::int as vendidos,
          count(*) filter (where fi.caso_exito)::int as casos_exito,
          count(*) filter (where fi.origen = 'sistema' and fi.fase = 'no_vendido')::int as no_vendidos,
          (select count(*)::int from setter.errores where revisado_at is null) as errores
        from setter.fichas fi join setter.formularios f on f.id = fi.formulario_id`,
    );
    // Cuántos leads hay de cada tipo (ruta) y por dónde llegaron (historia, reel u otros), para el menú de la izquierda.
    const tipos = await intentar(
      () => sql()`
        select f.ruta, case when v.id is null then 'otros' when v.formato = 'historia' then 'historia' when v.formato = 'bio' then 'bio' else 'reel' end as via, count(*)::int as n
        from setter.fichas fi join setter.formularios f on f.id = fi.formulario_id left join setter.videos v on v.id = f.video_id
        group by 1, 2`,
    );
    const rutas: Record<string, number> = {};
    for (const t of tipos) {
      const r = String(t.ruta ?? "antiguo");
      rutas[r] = (rutas[r] ?? 0) + (t.n as number);
      rutas[`${r}:${t.via}`] = t.n as number;
    }
    return Response.json({ ok: true, ...c, rutas }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
