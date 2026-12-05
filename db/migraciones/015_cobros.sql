-- Calendario de cobros: el plan de pagos de cada persona (reserva, cuotas y resto). Solo añade una tabla.
create table if not exists setter.cobros (
  id uuid primary key default gen_random_uuid(),
  ficha_id uuid not null references setter.fichas (id) on delete cascade,
  concepto text not null,
  orden integer not null default 0,
  importe_cents integer not null check (importe_cents > 0),
  moneda text not null default 'EUR' check (moneda in ('EUR', 'USD')),
  vence date,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'pagado', 'cancelado')),
  pagado_at timestamptz,
  nota text,
  creado_at timestamptz not null default now()
);
create index if not exists cobros_ficha_idx on setter.cobros (ficha_id, orden);
create index if not exists cobros_estado_idx on setter.cobros (estado, vence);
alter table setter.cobros enable row level security;
create policy app_cobros on setter.cobros for all to setter_app using (true) with check (true);
revoke all on setter.cobros from public, anon, authenticated;
grant select, insert, update, delete on setter.cobros to setter_app;
