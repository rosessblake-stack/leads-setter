-- Siguientes ventas: lo que una persona (que ya compró algo o no) quiere comprar después, con su probabilidad y sus notas.
create table if not exists setter.oportunidades (
  id uuid primary key default gen_random_uuid(),
  ficha_id uuid not null references setter.fichas (id) on delete cascade,
  producto text not null check (producto in ('online', 'presencial', 'asesoria')),
  estado text not null default 'interesada' check (estado in ('interesada', 'pre_reservada', 'vendida', 'perdida')),
  prob_reserva integer check (prob_reserva between 0 and 100),
  prob_venta integer check (prob_venta between 0 and 100),
  decide_at date,
  fechas text,
  importe_cents integer check (importe_cents > 0),
  moneda text not null default 'EUR' check (moneda in ('EUR', 'USD')),
  nota text,
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now()
);
create index if not exists oportunidades_ficha_idx on setter.oportunidades (ficha_id);
create index if not exists oportunidades_estado_idx on setter.oportunidades (producto, estado);
alter table setter.oportunidades enable row level security;
create policy app_oportunidades on setter.oportunidades for all to setter_app using (true) with check (true);
revoke all on setter.oportunidades from public, anon, authenticated;
grant select, insert, update, delete on setter.oportunidades to setter_app;
