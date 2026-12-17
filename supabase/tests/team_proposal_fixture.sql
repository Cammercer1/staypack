-- Fill out the lean proposal fixture with the columns present in StayPack.
alter table auth.users add column email text, add column email_confirmed_at timestamptz, add column raw_user_meta_data jsonb;
alter table public.agency_members add column id uuid primary key default gen_random_uuid(),
  add column role text not null default 'member', add column created_at timestamptz default now();
alter table public.agency_members enable row level security;
create function public.is_agency_admin(a uuid) returns boolean language sql as $$ select false $$;
create table public.agent_profiles(id uuid primary key, agency_id uuid, archived_at timestamptz, email text, name text);
create table public.billing_accounts(agency_id uuid);
create table public.billing_usage_events(agency_id uuid);
create policy billing_accounts_admin_read on public.billing_accounts for select to authenticated using(true);
create policy billing_usage_admin_read on public.billing_usage_events for select to authenticated using(true);
grant usage on schema public to service_role;
