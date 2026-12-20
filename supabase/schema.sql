-- ============================================================
-- TerlichesOnlineStore — Esquema completo para Supabase (PostgreSQL)
-- Proyecto: rdtmdrpfeqyszitegtrp
-- Ejecuta este archivo en el SQL Editor de tu panel Supabase.
-- ============================================================

-- 1. Extensiones necesarias
create extension if not exists "pgcrypto";

-- 2. Tabla de productos (tenis)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  brand text not null,
  category text not null check (category in ('Running', 'Casuales', 'Deportivos', 'Trail', 'Retro')),
  description text not null default '',
  price integer not null check (price >= 0),
  compare_at_price integer check (compare_at_price is null or compare_at_price >= 0),
  images jsonb not null default '[]'::jsonb,
  -- images: [{ "url": "...", "isPrimary": true }]
  sizes jsonb not null default '[]'::jsonb,
  -- sizes: [{ "size": "37", "stock": 3, "active": true }, ...]
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Secuencia legible para números de orden (#ORD-1024, ...)
create sequence if not exists public.order_number_seq start 1024 increment 1;

-- 4. Tabla de pedidos
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('#ORD-' || nextval('public.order_number_seq')::text),
  customer_name text not null,
  customer_phone text not null,
  delivery_type text not null check (delivery_type in ('domicilio', 'recoger')),
  city text not null default '',
  address text not null default '',
  payment_method text not null check (payment_method in ('transferencia', 'contraentrega')),
  notes text not null default '',
  items jsonb not null default '[]'::jsonb,
  -- items: [{ "productId": "...", "name": "...", "brand": "...", "size": "40", "quantity": 1, "unitPrice": 329900, "image": "..." }]
  subtotal integer not null check (subtotal >= 0),
  shipping_cost integer not null default 0 check (shipping_cost >= 0),
  total integer not null check (total >= 0),
  status text not null default 'Pendiente' check (status in ('Pendiente', 'Confirmado', 'En camino', 'Entregado', 'Cancelado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Tabla de configuración de la tienda (WhatsApp, envío gratis, etc.)
create table if not exists public.store_settings (
  id integer primary key check (id = 1),
  store_name text not null default 'TerlichesOnlineStore',
  whatsapp_number text not null default '573001234567',
  shipping_fee integer not null default 15000,
  free_shipping_threshold integer not null default 350000,
  currency text not null default 'COP',
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id)
values (1)
on conflict (id) do nothing;

-- 6. Tabla de administrador local (hash scrypt cuando no se usa Supabase Auth directo)
create table if not exists public.admin_credentials (
  id integer primary key check (id = 1),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- 7. Trigger para updated_at
create or replace function public.handle_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.handle_updated_at();

-- 8. Políticas de seguridad (Row Level Security)
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.store_settings enable row level security;
alter table public.admin_credentials enable row level security;

-- Lectura pública solo de productos activos (el admin usa service_role desde el servidor)
drop policy if exists "Productos activos visibles publicamente" on public.products;
create policy "Productos activos visibles publicamente"
  on public.products for select
  using (active = true);

drop policy if exists "Configuracion publica legible" on public.store_settings;
create policy "Configuracion publica legible"
  on public.store_settings for select
  using (true);

-- Nota: Las mutaciones de admin y creación de pedidos validados pasan por el servidor
-- con SUPABASE_SERVICE_ROLE_KEY para validar stock, precios y autenticación de forma segura.

-- 9. Habilitar Supabase Realtime para sincronización en vivo (RF-17, RF-18, RF-19)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'products'
  ) then
    alter publication supabase_realtime add table public.products;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'store_settings'
  ) then
    alter publication supabase_realtime add table public.store_settings;
  end if;
end $$;

-- 10. Bucket público para imágenes de tenis (RF-12)
insert into storage.buckets (id, name, public)
values ('sneaker-images', 'sneaker-images', true)
on conflict (id) do nothing;
