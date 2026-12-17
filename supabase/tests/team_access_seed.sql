-- Two existing offices and legacy pending invitations before the upgrade.
insert into auth.users(id,email,email_confirmed_at)
select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid, 'user'||i||'@example.org', case when i<>5 then now() end
from generate_series(1,40) i;
insert into public.agencies(id,name,slug)
values ('10000000-0000-4000-8000-000000000001','A','a'), ('10000000-0000-4000-8000-000000000002','B','b');
insert into public.agency_members(agency_id,user_id,role)
select ('10000000-0000-4000-8000-00000000000'||case when i=4 then 2 else 1 end)::uuid,
       ('00000000-0000-4000-8000-00000000000'||i)::uuid,
       case i when 2 then 'admin' when 3 then 'member' else 'owner' end
from generate_series(1,4) i;
insert into public.agency_invitations(agency_id,email,role,token_hash,invited_by)
select agency_id,'legacy-'||r||'@example.org',r,r,user_id from public.agency_members cross join unnest(array['admin','member']) r
where user_id='00000000-0000-4000-8000-000000000001';
insert into public.billing_accounts select id from public.agencies;
insert into public.billing_usage_events select id from public.agencies;
insert into public.agent_profiles(agency_id,name,email) select id,name,'user3@example.org' from public.agencies;
insert into public.listings(agency_id) select id from public.agencies;
insert into public.agency_contacts(agency_id) select id from public.agencies;
