-- ============================================================================
-- Nova Geo Finance ERP: 004_plant_link.sql
-- Connection to the plant (operations) app, and tracking of quartz received
-- against supplier invoices. Run in the FINANCE project, after 001_security.sql.
-- Safe to re-run.
-- ============================================================================
do $$ begin
  if to_regclass('public.purchases') is null or to_regprocedure('public.fin_secure_table(text)') is null then
    raise exception 'This is not the finance database, or 001_security.sql has not been run yet. Nothing was changed.';
  end if;
end $$;

-- The connection code. Approved users can use it, only an admin can change it.
-- Not in the audit trail, because the trail would keep a copy of the code.
create table if not exists plant_link (
  id         int primary key default 1 check (id = 1),
  url        text not null,
  anon_key   text not null,
  link_key   text not null,
  updated_at timestamptz not null default now()
);
alter table plant_link enable row level security;
revoke all on plant_link from anon;
grant select, insert, update, delete on plant_link to authenticated;
drop policy if exists "link read" on plant_link;
drop policy if exists "link add" on plant_link;
drop policy if exists "link change" on plant_link;
drop policy if exists "link remove" on plant_link;
create policy "link read"   on plant_link for select to authenticated using (fin_can_read());
create policy "link add"    on plant_link for insert to authenticated with check (fin_is_admin());
create policy "link change" on plant_link for update to authenticated using (fin_is_admin()) with check (fin_is_admin());
create policy "link remove" on plant_link for delete to authenticated using (fin_is_admin());

-- Which purchase a truck belongs to, when the invoice number alone does not tell
create table if not exists purchase_trucks (
  id          text primary key,   -- the truck's id in the plant app
  purchase_id text not null,
  created_at  timestamptz not null default now()
);
do $$ begin perform fin_secure_table('purchase_trucks'); end $$;
grant select, insert, update, delete on purchase_trucks to authenticated;

-- What happened about a weight difference, and the credit the supplier gave for it (GST included)
alter table purchases add column if not exists weight_status text check (weight_status in ('claimed','settled','accepted'));
alter table purchases add column if not exists weight_credit numeric not null default 0 check (weight_credit >= 0);
alter table purchases add column if not exists weight_note text;
notify pgrst, 'reload schema';
