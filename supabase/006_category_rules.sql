-- ============================================================================
-- Nova Geo Finance ERP: 006_category_rules.sql
-- Fixes "violates check constraint capital_items_category_check". The database kept
-- its own old lists of allowed categories and types, shorter than the lists in the app.
-- This removes those old lists. Changes no saved entry; rules on amounts stay.
-- Run in the FINANCE project. Safe to re-run.
-- ============================================================================
do $$
declare x record;
begin
  if to_regclass('public.capital_items') is null or to_regclass('public.bank_txns') is null then
    raise exception 'This is not the finance database. Nothing was changed.';
  end if;
  for x in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'c' and cardinality(c.conkey) = 1 and (c.conrelid, a.attname::text) in (
      select to_regclass('public.' || v.t)::oid, v.col from (values
        ('capital_items','category'), ('capital_items','payment_mode'), ('capital_items','funded_by'),
        ('expenses','category'), ('expenses','payment_mode'),
        ('partner_cashbook','type'), ('partner_cashbook','account_type'), ('partner_cashbook','payment_mode'),
        ('vendor_projects','category'), ('vendor_project_payments','payment_mode'),
        ('bank_labels','type'), ('bank_labels','target_category'), ('bank_labels','policy')
      ) as v(t, col) where to_regclass('public.' || v.t) is not null)
  loop
    execute format('alter table %s drop constraint %I', x.tbl, x.conname);
  end loop;
end $$;

select 'Ready: every category in the app can be saved' as result;
