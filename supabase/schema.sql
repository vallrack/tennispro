-- ============================================================
-- Terliches Online Store — Esquema completo para Supabase (PostgreSQL)
-- Proyecto: rdtmdrpfeqyszitegtrp
-- Ejecuta este archivo en el SQL Editor de tu panel Supabase.
-- ============================================================

-- 1. Extensiones necesarias
create extension if not exists "pgcrypto";

-- 2. Tabla de categorías dinámicas de productos
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_at timestamptz not null default now()
);

-- 2b. Tabla de productos (tenis)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  brand text not null,
  category text not null,
  description text not null default '',
  price integer not null check (price >= 0),
  compare_at_price integer check (compare_at_price is null or compare_at_price >= 0),
  cost_price integer not null default 0 check (cost_price >= 0),
  min_stock integer not null default 2 check (min_stock >= 0),
  colors jsonb not null default '[]'::jsonb,
  images jsonb not null default '[]'::jsonb,
  -- images: [{ "url": "...", "isPrimary": true }]
  sizes jsonb not null default '[]'::jsonb,
  -- sizes: [{ "size": "37", "stock": 3, "active": true }, ...]
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Elimina la restricción antigua de categorías fijas si la tabla ya existía
alter table public.products drop constraint if exists products_category_check;
alter table public.products add column if not exists cost_price integer not null default 0;
alter table public.products add column if not exists min_stock integer not null default 2;
alter table public.products add column if not exists colors jsonb not null default '[]'::jsonb;

-- 3. Secuencias legibles para pedidos (#ORD-1001, ...) y facturas (FAC-1001, ...)
create sequence if not exists public.order_number_seq start 1001 increment 1;
create sequence if not exists public.invoice_number_seq start 1001 increment 1;

-- 4. Tabla de pedidos (online y ventas POS)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('#ORD-' || nextval('public.order_number_seq')::text),
  invoice_number text unique,
  invoice_token text unique,
  invoiced_at timestamptz,
  source text not null default 'online',
  zone_id text,
  zone_name text not null default '',
  seller_id text,
  seller_name text not null default '',
  shift_id text,
  customer_name text not null,
  customer_phone text not null,
  delivery_type text not null check (delivery_type in ('domicilio', 'recoger')),
  city text not null default '',
  address text not null default '',
  payment_method text not null check (payment_method in ('efectivo', 'nequi', 'transferencia', 'contraentrega', 'fiado')),
  payment_status text not null default 'pendiente' check (payment_status in ('pagada', 'pendiente', 'anulada')),
  amount_received integer,
  change_amount integer,
  credit_account_id text,
  notes text not null default '',
  items jsonb not null default '[]'::jsonb,
  subtotal integer not null check (subtotal >= 0),
  shipping_cost integer not null default 0 check (shipping_cost >= 0),
  cost_total integer not null default 0 check (cost_total >= 0),
  total integer not null check (total >= 0),
  status text not null default 'Pendiente' check (status in ('Pendiente', 'Confirmado', 'En camino', 'Entregado', 'Cancelado')),
  void_reason text not null default '',
  voided_at timestamptz,
  voided_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders add column if not exists invoice_number text unique;
alter table public.orders add column if not exists invoice_token text unique;
alter table public.orders add column if not exists invoiced_at timestamptz;
alter table public.orders add column if not exists source text not null default 'online';
alter table public.orders add column if not exists zone_id text;
alter table public.orders add column if not exists zone_name text not null default '';
alter table public.orders add column if not exists seller_id text;
alter table public.orders add column if not exists seller_name text not null default '';
alter table public.orders add column if not exists shift_id text;
alter table public.orders add column if not exists payment_status text not null default 'pendiente';
alter table public.orders add column if not exists amount_received integer;
alter table public.orders add column if not exists change_amount integer;
alter table public.orders add column if not exists credit_account_id text;
alter table public.orders add column if not exists cost_total integer not null default 0;
alter table public.orders add column if not exists void_reason text not null default '';
alter table public.orders add column if not exists voided_at timestamptz;
alter table public.orders add column if not exists voided_by text not null default '';
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('efectivo', 'nequi', 'transferencia', 'contraentrega', 'fiado'));

-- 5. Tabla de configuración de la tienda (WhatsApp, recibos/QR, permisos por rol, etc.)
create table if not exists public.store_settings (
  id integer primary key check (id = 1),
  store_name text not null default 'Terliches Online Store',
  whatsapp_number text not null default '',
  shipping_fee integer not null default 15000,
  free_shipping_threshold integer not null default 350000,
  auto_send_invoice boolean not null default true,
  currency text not null default 'COP',
  hero_image_url text not null default '',
  hero_badge_label text not null default 'Edición Oficial',
  receipt_settings jsonb,
  role_permissions jsonb,
  updated_at timestamptz not null default now()
);

alter table public.store_settings add column if not exists auto_send_invoice boolean not null default true;
alter table public.store_settings add column if not exists hero_image_url text not null default '';
alter table public.store_settings add column if not exists hero_badge_label text not null default 'Edición Oficial';
alter table public.store_settings add column if not exists receipt_settings jsonb;
alter table public.store_settings add column if not exists role_permissions jsonb;

insert into public.store_settings (id)
values (1)
on conflict (id) do nothing;

-- 6. Tabla de administrador local (hash scrypt cuando no se usa Supabase Auth directo)
create table if not exists public.admin_credentials (
  id integer primary key check (id = 1),
  email text not null unique,
  phone text not null default '',
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.admin_credentials
  add column if not exists phone text not null default '';
alter table public.admin_credentials
  add column if not exists updated_at timestamptz not null default now();

-- 6b. Tabla de sesiones persistentes de administrador / empleados (solo hash SHA-256 del token)
create table if not exists public.admin_sessions (
  token_hash text primary key,
  user_id text not null default '',
  name text not null default '',
  role text not null default 'super_admin',
  email text not null,
  phone text not null default '',
  source text not null default 'supabase',
  auth_origin text not null default 'admin_credentials',
  auth_user_id text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.admin_sessions add column if not exists user_id text not null default '';
alter table public.admin_sessions add column if not exists name text not null default '';
alter table public.admin_sessions add column if not exists role text not null default 'super_admin';

-- 6d. Usuarios / Empleados con roles (RBAC)
create table if not exists public.staff_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  phone text not null default '',
  role text not null default 'cajero' check (role in ('super_admin', 'admin', 'cajero', 'toma_pedidos')),
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6e. Sedes / Zonas / Puntos de venta
create table if not exists public.store_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 6f. Control de Caja: Turnos y Gastos/Egresos
create table if not exists public.cash_shifts (
  id uuid primary key default gen_random_uuid(),
  opened_by_id text not null default '',
  opened_by_name text not null default '',
  opened_at timestamptz not null default now(),
  closed_by_id text,
  closed_by_name text not null default '',
  closed_at timestamptz,
  opening_amount integer not null default 0 check (opening_amount >= 0),
  closing_counted_amount integer,
  expected_cash integer,
  difference integer,
  notes text not null default '',
  status text not null default 'abierto' check (status in ('abierto', 'cerrado'))
);

create table if not exists public.cash_expenses (
  id uuid primary key default gen_random_uuid(),
  shift_id text,
  amount integer not null check (amount > 0),
  category text not null default 'General',
  description text not null default '',
  created_by_id text not null default '',
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

-- 6g. Fiados / Cuentas corrientes de clientes
create table if not exists public.credit_accounts (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  customer_phone text not null default '',
  document_id text not null default '',
  credit_limit integer not null default 0 check (credit_limit >= 0),
  balance integer not null default 0 check (balance >= 0),
  notes text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.credit_accounts(id) on delete cascade,
  type text not null check (type in ('cargo', 'abono')),
  amount integer not null check (amount > 0),
  payment_method text not null default '',
  order_id text,
  order_number text not null default '',
  note text not null default '',
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

-- 6h. Registro de auditoría
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  entity text not null,
  entity_id text not null default '',
  summary text not null,
  actor_name text not null default '',
  actor_role text not null default '',
  actor_email text not null default '',
  created_at timestamptz not null default now()
);

-- 6c. Función atómica para emitir factura única de un pedido
create or replace function public.issue_order_invoice(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return null;
  end if;
  if v_order.invoice_number is not null and v_order.invoice_token is not null then
    return v_order;
  end if;

  update public.orders
  set
    invoice_number = coalesce(invoice_number, 'FAC-' || nextval('public.invoice_number_seq')::text),
    invoice_token = coalesce(invoice_token, encode(gen_random_bytes(16), 'hex')),
    invoiced_at = coalesce(invoiced_at, now()),
    updated_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.issue_order_invoice(uuid) from public, anon, authenticated;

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

drop trigger if exists trg_admin_credentials_updated_at on public.admin_credentials;
create trigger trg_admin_credentials_updated_at
  before update on public.admin_credentials
  for each row execute function public.handle_updated_at();

-- 8. Políticas de seguridad (Row Level Security)
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.store_settings enable row level security;
alter table public.admin_credentials enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.staff_users enable row level security;
alter table public.store_zones enable row level security;
alter table public.cash_shifts enable row level security;
alter table public.cash_expenses enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "Categorias visibles publicamente" on public.categories;
create policy "Categorias visibles publicamente"
  on public.categories for select
  using (true);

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
    where pubname = 'supabase_realtime' and tablename = 'categories'
  ) then
    alter publication supabase_realtime add table public.categories;
  end if;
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
