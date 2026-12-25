-- SolviPath — Premium mensual en la app de iPhone (App Store).
-- Una fila por suscripción de Apple. Solo la Edge Function "verificar-compra-apple" (clave de servicio) lee y
-- escribe aquí. Al borrar la cuenta (auth.users) las filas se borran en cascada.
create table if not exists public.compras_apple (
  original_transaction_id text primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  product_id     text not null,
  estado         text not null,
  activa         boolean not null default false,
  vence_en       timestamptz,
  prueba         boolean not null default false,
  actualizado    timestamptz not null default now(),
  constraint compras_apple_id_len check (char_length(original_transaction_id) between 1 and 30),
  constraint compras_apple_product_len check (char_length(product_id) between 1 and 100)
);
create index if not exists compras_apple_user_idx on public.compras_apple (user_id);

alter table public.compras_apple enable row level security;
revoke all on public.compras_apple from public, anon, authenticated;
grant select, insert, update, delete on public.compras_apple to service_role;
