-- ============================================================================
-- Nova Geo Finance ERP: 005_missing_columns.sql
-- Fixes "Could not find the 'bank_txn_id' column of 'purchases'". Adds columns the
-- app saves to, where the table does not have them yet. Changes no saved entry.
-- Run in the FINANCE project. Safe to re-run.
-- The result at the end says whether purchases can be saved.
-- ============================================================================
do $$
declare x record;
begin
  if to_regclass('public.purchases') is null or to_regclass('public.bank_txns') is null then
    raise exception 'This is not the finance database. Nothing was changed.';
  end if;
  for x in select * from (values
    ('purchases','bank_txn_id','text'), ('purchases','description','text'), ('purchases','invoice_no','text'), ('purchases','remarks','text'),
    ('purchases','gst_pct','numeric'), ('purchases','taxable_amount','numeric'), ('purchases','gst_amount','numeric'), ('purchases','total_amount','numeric'),
    ('expenses','bank_txn_id','text'), ('expenses','paid_to','text'), ('expenses','reference','text'), ('expenses','paid_by_partner','text'),
    ('capital_items','bank_txn_id','text'), ('capital_items','paid_to','text'), ('capital_items','reference','text'), ('capital_items','paid_by_partner','text'),
    ('partner_cashbook','bank_txn_id','text'), ('partner_cashbook','remarks','text')
  ) as c(t, col, ty) loop
    if to_regclass('public.' || x.t) is not null then
      execute format('alter table public.%I add column if not exists %I %s', x.t, x.col, x.ty);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';

-- Anything else in the purchases table that would stop a save
with sent(col) as (select unnest(array['p_date','supplier_id','description','quantity_mt','rate_per_mt','gst_pct','taxable_amount','gst_amount','total_amount','invoice_no','remarks','bank_txn_id'])),
have as (select * from information_schema.columns where table_schema = 'public' and table_name = 'purchases'),
bad as (
  select 'Missing column: ' || s.col as problem from sent s where not exists (select 1 from have h where h.column_name = s.col)
  union all select 'The database works this out itself: ' || h.column_name from have h join sent s on s.col = h.column_name where h.is_generated = 'ALWAYS'
  union all select 'The database needs a value for: ' || h.column_name from have h
    where h.is_nullable = 'NO' and h.column_default is null and h.is_identity = 'NO' and h.is_generated = 'NEVER' and h.column_name not in (select col from sent)
      and not exists (select 1 from pg_trigger g where g.tgrelid = 'public.purchases'::regclass and not g.tgisinternal and g.tgname <> 'fin_audit')
)
select problem as result from bad union all select 'Ready: purchases can be saved' where not exists (select 1 from bad);
