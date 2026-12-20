-- SolviPath 3.2 — Premium mensual con Google Play Billing.
-- Una fila por token de compra de Google Play (suscripción). Solo la Edge Function "verificar-compra"
-- (clave de servicio) lee y escribe aquí; el navegador y la app no tienen ningún permiso.
-- Sirve para: (1) que un token quede ligado a UNA sola cuenta, y (2) calcular la membresía con todas
-- las compras de la persona (la de mayor vencimiento gana).
-- Al borrar la cuenta (auth.users) las filas se borran en cascada.

create table if not exists public.compras_google (
  purchase_token text primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  product_id     text not null,
  estado         text not null,
  activa         boolean not null default false,
  vence_en       timestamptz,
  prueba         boolean not null default false,
  actualizado    timestamptz not null default now(),
  constraint compras_google_token_len check (char_length(purchase_token) between 1 and 4096),
  constraint compras_google_product_len check (char_length(product_id) between 1 and 100),
  constraint compras_google_estado_len check (char_length(estado) between 1 and 60)
);
create index if not exists compras_google_user_idx on public.compras_google (user_id);

alter table public.compras_google enable row level security;
revoke all on public.compras_google from public, anon, authenticated;
grant select, insert, update, delete on public.compras_google to service_role;
-- Sin políticas para authenticated: nadie fuera del servidor puede ver ni cambiar estas filas.
