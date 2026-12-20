-- ============================================================
-- Terliches Online Store — Limpieza total de datos de prueba
-- Proyecto Supabase: rdtmdrpfeqyszitegtrp
--
-- QUÉ HACE:
--   Elimina TODOS los registros operativos / de prueba:
--     • credit_transactions, credit_accounts
--     • cash_expenses, cash_shifts
--     • orders
--     • products, categories
--     • store_zones
--     • audit_logs
--   Reinicia las secuencias de pedidos y facturas a 1001.
--   Asegura que store_settings conserve la marca oficial
--   'Terliches Online Store' y limpia el WhatsApp de ejemplo
--   ('573001234567') si aún estuviera guardado.
--
-- QUÉ CONSERVA INTACTO:
--   • public.admin_credentials  (usuario administrador)
--   • public.staff_users        (usuarios del sistema)
--   • public.admin_sessions     (sesiones activas)
--   • auth.users                (autenticación de Supabase)
--
-- Ejecuta este script en Supabase SQL Editor.
-- ============================================================

begin;

do $$
begin
  if to_regclass('public.credit_transactions') is not null then
    delete from public.credit_transactions;
  end if;

  if to_regclass('public.credit_accounts') is not null then
    delete from public.credit_accounts;
  end if;

  if to_regclass('public.cash_expenses') is not null then
    delete from public.cash_expenses;
  end if;

  if to_regclass('public.cash_shifts') is not null then
    delete from public.cash_shifts;
  end if;

  if to_regclass('public.orders') is not null then
    delete from public.orders;
  end if;

  if to_regclass('public.products') is not null then
    delete from public.products;
  end if;

  if to_regclass('public.categories') is not null then
    delete from public.categories;
  end if;

  if to_regclass('public.store_zones') is not null then
    delete from public.store_zones;
  end if;

  if to_regclass('public.audit_logs') is not null then
    delete from public.audit_logs;
  end if;

  if to_regclass('public.order_number_seq') is not null then
    perform setval('public.order_number_seq', 1001, false);
  end if;

  if to_regclass('public.invoice_number_seq') is not null then
    perform setval('public.invoice_number_seq', 1001, false);
  end if;

  if to_regclass('public.store_settings') is not null then
    update public.store_settings
    set
      store_name = 'Terliches Online Store',
      whatsapp_number = case
        when whatsapp_number = '573001234567' then ''
        else whatsapp_number
      end,
      receipt_settings = case
        when receipt_settings is null then null
        else jsonb_set(
          jsonb_set(
            receipt_settings,
            '{businessName}',
            '"Terliches Online Store"'::jsonb,
            true
          ),
          '{logoUrl}',
          case
            when coalesce(receipt_settings->>'logoUrl', '') = ''
              then '"/assets/aistudio/TER_5b3284e9.jpg"'::jsonb
            else to_jsonb(receipt_settings->>'logoUrl')
          end,
          true
        )
      end,
      updated_at = now()
    where id = 1;
  end if;
end $$;

commit;

-- Verificación rápida después de limpiar:
select 'products' as tabla, count(*) as registros from public.products
union all select 'categories', count(*) from public.categories
union all select 'orders', count(*) from public.orders
union all select 'store_zones', count(*) from public.store_zones
union all select 'cash_shifts', count(*) from public.cash_shifts
union all select 'cash_expenses', count(*) from public.cash_expenses
union all select 'credit_accounts', count(*) from public.credit_accounts
union all select 'credit_transactions', count(*) from public.credit_transactions
union all select 'audit_logs', count(*) from public.audit_logs
union all select 'admin_credentials (conservado)', count(*) from public.admin_credentials
union all select 'staff_users (conservado)', count(*) from public.staff_users;
