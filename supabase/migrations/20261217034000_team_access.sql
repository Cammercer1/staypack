-- Deploy with the team API. Membership is the only login grant.
begin;
alter table public.agency_members
  add column revision integer not null default 1,
  add column agent_profile_id uuid references public.agent_profiles(id) on delete set null;
create unique index agency_member_presenter on public.agency_members(agent_profile_id) where agent_profile_id is not null;
alter table public.agency_invitations
  add column revision integer not null default 1,
  add column agent_profile_id uuid references public.agent_profiles(id) on delete set null,
  add column issuer_membership_id uuid,
  add column accepted_membership_id uuid,
  add column issued_at timestamptz,
  add column send_attempt uuid,
  add column delivery text check (delivery in ('sending','accepted','failed','unknown'));
drop index public.agency_invitations_pending_email_unique_idx;
create unique index agency_outstanding_email on public.agency_invitations(agency_id,lower(btrim(email)))
  where accepted_at is null and revoked_at is null;
create index agency_team_page on public.agency_members(agency_id,created_at,id);
create index agency_invite_issuer on public.agency_invitations(issuer_membership_id) where accepted_at is null and revoked_at is null;

-- Preserve eligible legacy Member links only. Old Admin grants lacked Owner consent.
update public.agency_invitations i set issuer_membership_id=m.id, issued_at=i.created_at
from public.agency_members m where i.invited_by=m.user_id and i.agency_id=m.agency_id
  and m.role in ('admin','owner') and m.created_at<=i.created_at and i.role='member'
  and i.accepted_at is null and i.revoked_at is null;
update public.agency_invitations set revoked_at=now()
  where issuer_membership_id is null and accepted_at is null and revoked_at is null;

create table public.team_events (
  id bigint generated always as identity primary key,
  agency_id uuid not null,
  actor_id uuid not null,
  action text not null,
  target_id uuid,
  subject_id uuid,
  old_role text,
  new_role text,
  profile_id uuid,
  operation_id uuid,
  happened_at timestamptz not null default clock_timestamp(),
  unique(actor_id,operation_id)
);
create index team_event_history on public.team_events(agency_id,happened_at desc);
create index team_departure on public.team_events(subject_id,happened_at desc) where action='remove';
alter table public.team_events enable row level security;
revoke all on public.team_events from public,anon,authenticated,service_role;
grant select,insert on public.team_events to service_role;
revoke all on public.agency_invitations from public,anon,authenticated;
revoke all on public.agency_members from public,anon,authenticated;
grant select on public.agency_members to authenticated;
revoke truncate,trigger,references on public.agencies from public,anon,authenticated;
revoke insert on public.agencies from public,anon,authenticated;
drop policy if exists "Authenticated users can create agencies" on public.agencies;
drop policy if exists "Admins can manage agency memberships" on public.agency_members;
drop policy if exists "Members can view agency memberships" on public.agency_members;
create policy membership_self on public.agency_members for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "Members can create agent profiles" on public.agent_profiles;
create policy profile_manager_create on public.agent_profiles for insert to authenticated with check(public.is_agency_admin(agency_id));
alter policy billing_accounts_admin_read on public.billing_accounts using (
  exists(select from public.agency_members m where m.agency_id=billing_accounts.agency_id and m.user_id=(select auth.uid()) and m.role='owner'));
alter policy billing_usage_admin_read on public.billing_usage_events using (
  exists(select from public.agency_members m where m.agency_id=billing_usage_events.agency_id and m.user_id=(select auth.uid()) and m.role='owner'));

-- Check the transition itself, including changes via the general update RPCs.
create function public.guard_team_archive() returns trigger language plpgsql security invoker set search_path='' as $$
declare was_archived boolean:=false; archived boolean;
begin
  if current_user in ('authenticated','anon') then
    if tg_table_name='agency_contacts' then
      archived:=new.archived_at is not null;
      if tg_op='UPDATE' then was_archived:=old.archived_at is not null; end if;
    else
      archived:=coalesce(new.status='archived',false);
      if tg_op='UPDATE' then was_archived:=coalesce(old.status='archived',false); end if;
    end if;
    if archived is distinct from was_archived and not public.is_agency_admin(new.agency_id) then
      raise insufficient_privilege using message='An Owner or Admin must archive or restore shared work.';
    end if;
  end if;
  return new;
end $$;
create trigger team_archive before insert or update on public.reports for each row execute function public.guard_team_archive();
create trigger team_archive before insert or update on public.listings for each row execute function public.guard_team_archive();
create trigger team_archive before insert or update on public.agency_contacts for each row execute function public.guard_team_archive();

create function public.guard_team_member() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if (old.id,old.agency_id,old.user_id) is distinct from (new.id,new.agency_id,new.user_id) then
      raise exception 'Membership identity cannot change';
    end if;
    new.revision:=old.revision+1;
  end if;
  if tg_op<>'INSERT' then
    perform 1 from public.agencies where id=old.agency_id for update;
    if found and old.role='owner' and (tg_op='DELETE' or new.role<>'owner')
      and not exists(select from public.agency_members where agency_id=old.agency_id and id<>old.id and role='owner') then
      raise sqlstate 'PT409' using message='Keep at least one Owner.';
    end if;
    update public.agency_invitations set revoked_at=now(), revision=revision+1
      where issuer_membership_id=old.id and accepted_at is null and revoked_at is null
        and (tg_op='DELETE' or new.role='member' or (new.role='admin' and role='admin'));
  end if;
  if tg_op='DELETE' then return old; end if;
  if new.agent_profile_id is not null then
    perform 1 from public.agent_profiles where id=new.agent_profile_id and agency_id=new.agency_id and archived_at is null for share;
    if not found then raise sqlstate 'PT409' using message='Select an active profile from this office.'; end if;
  end if;
  return new;
end $$;
create trigger team_member_guard before insert or update or delete on public.agency_members
  for each row execute function public.guard_team_member();

create function public.clear_archived_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.agency_members set agent_profile_id=null where agent_profile_id=new.id;
  update public.agency_invitations set agent_profile_id=null,revision=revision+1
    where agent_profile_id=new.id and revoked_at is null and accepted_at is null;
  return new;
end $$;
create trigger team_profile_archived after update of archived_at on public.agent_profiles
  for each row when (old.archived_at is null and new.archived_at is not null) execute function public.clear_archived_profile();

-- Auth data never enters a public view. All calls require an actor resolved by the server.
create function public.team_roster(p_actor uuid,p_agency uuid,p_search text default '',p_state text default 'all',p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform 1 from public.agency_members where agency_id=p_agency and user_id=p_actor and role in ('owner','admin') for share;
  if not found then raise insufficient_privilege; end if;
  with roster as (
    select m.id, m.role, m.revision, m.agent_profile_id, m.created_at, u.email::text,
      coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name','')) as name,
      m.user_id=p_actor as self,'active' as status,null::timestamptz as expires_at,null::text as delivery
      from public.agency_members m join auth.users u on u.id=m.user_id where m.agency_id=p_agency
    union all
    select i.id,i.role,i.revision,i.agent_profile_id,coalesce(i.issued_at,i.created_at),i.email,null,false,
      case when i.expires_at>now() then 'pending' else 'expired' end,i.expires_at,
      case when i.delivery='sending' and i.issued_at<now()-interval '2 minutes' then 'unknown' else i.delivery end
      from public.agency_invitations i where i.agency_id=p_agency and i.accepted_at is null and i.revoked_at is null
  ), filtered as (
    select * from roster r where (p_state='all' or r.status=p_state)
      and strpos(lower(concat_ws(' ',r.email,r.name)),lower(btrim(p_search)))>0
  ), page as (
    select * from filtered order by self desc,created_at desc,id offset greatest(0,p_offset) limit 25
  )
  select jsonb_build_object('rows',coalesce((select jsonb_agg(page order by self desc,created_at desc,id) from page),'[]'),
    'total',(select count(*) from filtered),
    'profiles',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'email',p.email,
      'linked',exists(select from public.agency_members m where m.agent_profile_id=p.id),
      'invited',exists(select from public.agency_invitations i where i.agent_profile_id=p.id
        and i.revoked_at is null and i.accepted_at is null and i.expires_at>now())) order by lower(p.name),p.id)
      from public.agent_profiles p where p.agency_id=p_agency and p.archived_at is null),'[]')) into result;
  return result;
end $$;

-- All mutations take the agency row lock before reading actor/target authority.
create function public.manage_team(p_actor uuid,p_agency uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.agency_members; target public.agency_members; invite public.agency_invitations;
  tid uuid:=(p_data->>'id')::uuid; profile uuid:=(p_data->>'profileId')::uuid;
  requested text:=p_data->>'role'; addr text:=lower(btrim(p_data->>'email'));
  attempt uuid:=(p_data->>'attempt')::uuid; op uuid:=(p_data->>'operationId')::uuid;
  response jsonb:='{}'; before_role text; subject uuid;
begin
  -- Serialize joining, leaving and onboarding across offices before the office lock.
  if p_action='remove' or (p_action='ownership' and requested='remove') then
    select user_id into subject from public.agency_members where agency_id=p_agency and id=tid;
    perform pg_advisory_xact_lock(hashtextextended(subject::text,42));
  end if;
  perform 1 from public.agencies where id=p_agency for update;
  select * into actor from public.agency_members where agency_id=p_agency and user_id=p_actor for update;
  if not found or actor.role not in ('owner','admin') then raise insufficient_privilege; end if;
  if actor.id is distinct from (p_data->>'actorMembership')::uuid or actor.revision is distinct from (p_data->>'actorRevision')::integer then
    raise sqlstate 'PT409' using message='Your access changed. Refresh the page.'; end if;

  if p_action in ('invite','resend','cancel') then
    if p_action<>'cancel' and op is not null and exists(select from public.team_events where actor_id=p_actor and operation_id=op) then
      return jsonb_build_object('duplicate',true);
    end if;
    if p_action<>'invite' then
      select * into invite from public.agency_invitations where id=tid and agency_id=p_agency
        and accepted_at is null and revoked_at is null for update;
      if not found then raise sqlstate 'PT404' using message='Invitation unavailable.'; end if;
      if invite.revision is distinct from (p_data->>'revision')::integer then raise sqlstate 'PT409' using message='Invitation changed. Refresh and try again.'; end if;
      requested:=invite.role; addr:=invite.email; profile:=invite.agent_profile_id;
    end if;
    if requested is null or requested not in ('admin','member') or (requested='admin' and actor.role<>'owner') then raise insufficient_privilege; end if;
    if p_action='cancel' then
      update public.agency_invitations set revoked_at=now(),revision=revision+1 where id=tid;
    else
      if addr is null or addr='' or attempt is null or op is null or coalesce(p_data->>'hash','') !~ '^[a-f0-9]{64}$' then raise insufficient_privilege; end if;
      if exists(select from public.agency_members m join auth.users u on m.user_id=u.id
        where m.agency_id=p_agency and lower(btrim(u.email))=addr) then
        raise sqlstate 'PT409' using message='This person already has access. Open their row to link an agent profile.'; end if;
      if p_action='invite' and exists(select from public.agency_invitations where agency_id=p_agency
        and lower(btrim(email))=addr and revoked_at is null and accepted_at is null) then
        raise sqlstate 'PT409' using message='An invitation already exists. Open its row to resend or cancel.'; end if;
      if profile is not null and (
        not exists(select from public.agent_profiles where id=profile and agency_id=p_agency and archived_at is null for share)
        or exists(select from public.agency_members where agent_profile_id=profile)
        or exists(select from public.agency_invitations where agent_profile_id=profile and id is distinct from tid
          and accepted_at is null and revoked_at is null and expires_at>now())) then
        raise sqlstate 'PT409' using message='Choose an available agent profile.'; end if;
      if exists(select from public.agency_invitations where agency_id=p_agency and lower(btrim(email))=addr and issued_at>now()-interval '60 seconds')
         or (select count(*) from public.team_events where action in ('invite','resend') and happened_at>now()-interval '1 hour'
           and (agency_id=p_agency or actor_id=p_actor))>=60 then
        raise sqlstate 'PT429' using message='Please wait before sending another invitation.'; end if;
      if p_action='invite' then
        insert into public.agency_invitations(agency_id,email,role,agent_profile_id,invited_by,issuer_membership_id,token_hash,issued_at,send_attempt,delivery)
        values(p_agency,addr,requested,profile,p_actor,actor.id,p_data->>'hash',clock_timestamp(),attempt,'sending') returning id into tid;
      else
        update public.agency_invitations set invited_by=p_actor,issuer_membership_id=actor.id,token_hash=p_data->>'hash',
          issued_at=clock_timestamp(),expires_at=clock_timestamp()+interval '14 days',send_attempt=attempt,delivery='sending',revision=revision+1 where id=tid;
      end if;
      response:=jsonb_build_object('id',tid,'email',addr,'role',requested);
    end if;
  else
    select * into target from public.agency_members where agency_id=p_agency and id=tid for update;
    if not found then raise sqlstate 'PT404' using message='Teammate unavailable.'; end if;
    if target.revision is distinct from (p_data->>'revision')::integer then raise sqlstate 'PT409' using message='Access changed. Refresh and try again.'; end if;
    subject:=target.user_id; before_role:=target.role;
    if p_action='link' then
      if actor.role='admin' and target.role<>'member' and target.id<>actor.id then raise insufficient_privilege; end if;
      if profile is not null and (exists(select from public.agency_members where agent_profile_id=profile and id<>tid)
        or exists(select from public.agency_invitations where agent_profile_id=profile and revoked_at is null and accepted_at is null and expires_at>now())) then
        raise sqlstate 'PT409' using message='This agent profile is in use.'; end if;
      update public.agency_members set agent_profile_id=profile where id=tid;
      requested:=target.role;
    else
      if actor.id=target.id or (actor.role='admin' and target.role<>'member') then raise insufficient_privilege; end if;
      if p_action='ownership' then
        if actor.role<>'owner' or not coalesce((p_data->>'verified')::boolean,false)
          or not ((target.role='admin' and requested='owner') or (target.role='owner' and requested in ('admin','remove')))
          or requested is null then raise insufficient_privilege; end if;
      elsif p_action='role' then
        if actor.role<>'owner' or target.role='owner' or requested is null or requested not in ('admin','member') then raise insufficient_privilege; end if;
      elsif p_action='remove' and target.role<>'owner' then requested:='remove';
      else raise insufficient_privilege;
      end if;
      if requested='remove' then
        delete from public.agency_members where id=tid;
        requested:=null; p_action:='remove';
      else
        update public.agency_members set role=requested where id=tid;
      end if;
    end if;
  end if;
  insert into public.team_events(agency_id,actor_id,action,target_id,subject_id,old_role,new_role,profile_id,operation_id)
    values(p_agency,p_actor,p_action,tid,subject,before_role,requested,profile,op);
  return response;
end $$;

create function public.join_team(p_actor uuid,p_hash text,p_invitation uuid,p_revision integer) returns uuid language plpgsql security definer set search_path='' as $$
declare office uuid; addr text; invite public.agency_invitations; member uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,42));
  select lower(btrim(email)) into addr from auth.users where id=p_actor and email_confirmed_at is not null for update;
  if addr is null then raise insufficient_privilege; end if;
  select agency_id into office from public.agency_invitations where token_hash=p_hash;
  perform 1 from public.agencies where id=office for update;
  select * into invite from public.agency_invitations where token_hash=p_hash and id=p_invitation and agency_id=office for update;
  if not found or invite.revoked_at is not null or invite.expires_at<=clock_timestamp() then
    raise sqlstate 'PT410' using message='This invitation is unavailable. Ask for a new one.'; end if;
  if lower(btrim(invite.email))<>addr then raise insufficient_privilege; end if;
  select id into member from public.agency_members where user_id=p_actor;
  if invite.accepted_at is not null then
    if invite.accepted_by=p_actor and invite.accepted_membership_id=member then return office; end if;
    raise sqlstate 'PT410' using message='This invitation has already been used.';
  end if;
  if invite.revision is distinct from p_revision then raise sqlstate 'PT409' using message='Your invitation changed. Reopen the email.'; end if;
  if member is not null then raise sqlstate 'PT409' using message='Your account already belongs to an office. Ask your office manager for help.'; end if;
  if exists(select from public.team_events where subject_id=p_actor and action='remove' and happened_at>=invite.issued_at)
    or not exists(select from public.agency_members where id=invite.issuer_membership_id and agency_id=office
      and user_id=invite.invited_by and (role='owner' or (role='admin' and invite.role='member'))) then
    raise sqlstate 'PT410' using message='Ask your manager for a new invitation.'; end if;
  insert into public.agency_members(agency_id,user_id,role,agent_profile_id)
    values(office,p_actor,invite.role,invite.agent_profile_id) returning id into member;
  update public.agency_invitations set accepted_at=clock_timestamp(),accepted_by=p_actor,accepted_membership_id=member,
    revision=revision+1 where id=invite.id;
  insert into public.team_events(agency_id,actor_id,action,target_id,subject_id,new_role,profile_id)
    values(office,p_actor,'join',member,p_actor,invite.role,invite.agent_profile_id);
  return office;
end $$;

-- Insert only the supplied, server-validated columns to preserve agency defaults.
create function public.start_office(p_actor uuid,p_fields jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare office public.agencies; member uuid; cols text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,42));
  select string_agg(quote_ident(key),',' order by key) into cols from jsonb_object_keys(p_fields) key
    where key not in ('id','created_at','updated_at');
  execute format('insert into public.agencies(%s) select %s from jsonb_populate_record(null::public.agencies,$1) returning *',cols,cols)
    into office using p_fields;
  insert into public.agency_members(agency_id,user_id,role) values(office.id,p_actor,'owner') returning id into member;
  insert into public.team_events(agency_id,actor_id,action,target_id,subject_id,new_role)
    values(office.id,p_actor,'create',member,p_actor,'owner');
  return to_jsonb(office);
end $$;

revoke all on function public.team_roster(uuid,uuid,text,text,integer),public.manage_team(uuid,uuid,text,jsonb),
  public.join_team(uuid,text,uuid,integer),public.start_office(uuid,jsonb),public.guard_team_member(),public.clear_archived_profile(),
  public.guard_team_archive() from public,anon,authenticated;
grant execute on function public.team_roster(uuid,uuid,text,text,integer),public.manage_team(uuid,uuid,text,jsonb),
  public.join_team(uuid,text,uuid,integer),public.start_office(uuid,jsonb) to service_role;
-- Validate the membership again after any draft processing or file upload.
create function public.team_save_proposal(p_actor uuid,p_member uuid,p_agency_id uuid,p_report_id uuid,p_revision integer,p_draft jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.agency_members where id=p_member and agency_id=p_agency_id and user_id=p_actor for share;
  if not found then raise insufficient_privilege; end if;
  return to_jsonb(public.save_digital_proposal(p_agency_id,p_report_id,p_revision,p_draft));
end $$;

create function public.team_attach_proposal(p_actor uuid,p_member uuid,p_agency uuid,p_report uuid,p_id uuid,p_name text,p_bytes integer)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.agency_members where id=p_member and agency_id=p_agency and user_id=p_actor for share;
  if not found then raise insufficient_privilege; end if;
  perform 1 from public.reports where id=p_report and agency_id=p_agency and status<>'archived' for update;
  if not found then raise sqlstate 'PT404' using message='Active appraisal not found.'; end if;
  if (select count(*) from public.digital_proposal_attachments where report_id=p_report and agency_id=p_agency)>=50 then
    raise sqlstate 'PT409' using message='This proposal has reached its document limit.'; end if;
  insert into public.digital_proposal_attachments(id,agency_id,report_id,name,byte_size,storage_path)
    values(p_id,p_agency,p_report,p_name,p_bytes,p_agency::text||'/'||p_report::text||'/'||p_id::text||'.pdf');
end $$;
revoke all on function public.team_save_proposal(uuid,uuid,uuid,uuid,integer,jsonb),
  public.team_attach_proposal(uuid,uuid,uuid,uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.team_save_proposal(uuid,uuid,uuid,uuid,integer,jsonb),
  public.team_attach_proposal(uuid,uuid,uuid,uuid,uuid,text,integer) to service_role;

-- Publishing can take several seconds of asset preparation. Recheck the
-- original membership at commit, holding it until the snapshot is durable.
create function public.team_publish_proposal(p_actor uuid,p_member uuid,p_agency_id uuid,p_report_id uuid,p_revision integer,
  p_snapshot jsonb,p_token text,p_content_hash text,p_source_fingerprint text,p_assignment_version integer,
  p_report_updated timestamptz,p_listing_updated timestamptz,p_appraisal_updated timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  perform 1 from public.agency_members where id=p_member and agency_id=p_agency_id and user_id=p_actor for share;
  if not found then raise insufficient_privilege; end if;
  result:=public.publish_digital_proposal_v3(p_agency_id,p_report_id,p_revision,p_snapshot,p_token,p_content_hash,
    p_source_fingerprint,p_assignment_version,p_report_updated,p_listing_updated,p_appraisal_updated);
  insert into public.team_events(agency_id,actor_id,action,target_id,subject_id)
    values(p_agency_id,p_actor,'publish',(result->>'link_id')::uuid,p_report_id);
  return result;
end $$;

create function public.team_revoke_proposal(p_actor uuid,p_member uuid,p_agency uuid,p_report uuid,p_link uuid,p_version uuid)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare receipt timestamptz;
begin
  perform 1 from public.agency_members where id=p_member and agency_id=p_agency and user_id=p_actor for share;
  if not found then raise insufficient_privilege; end if;
  -- Link identity wins over an old version displayed in another tab.
  with removed as (
    update public.digital_proposal_links set revoked_at=clock_timestamp()
      where agency_id=p_agency and report_id=p_report and revoked_at is null
      and case when p_link is not null then id=p_link else version_id=p_version end
      returning id
  )
  insert into public.team_events(agency_id,actor_id,action,target_id,subject_id)
    select p_agency,p_actor,'revoke',id,p_report from removed;
  select max(revoked_at) into receipt from public.digital_proposal_links
    where agency_id=p_agency and report_id=p_report
      and case when p_link is not null then id=p_link else version_id=p_version end;
  if receipt is null then raise sqlstate 'PT404' using message='Share link not found.'; end if;
  return receipt;
end $$;
revoke all on function public.team_publish_proposal(uuid,uuid,uuid,uuid,integer,jsonb,text,text,text,integer,timestamptz,timestamptz,timestamptz),
  public.team_revoke_proposal(uuid,uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.team_publish_proposal(uuid,uuid,uuid,uuid,integer,jsonb,text,text,text,integer,timestamptz,timestamptz,timestamptz),
  public.team_revoke_proposal(uuid,uuid,uuid,uuid,uuid,uuid) to service_role;
commit;
