-- Simulate actual browser credentials, including forged writes outside the UI.
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
do $$
declare a uuid:='10000000-0000-4000-8000-000000000001';
begin
  assert (select count(*)=1 from public.agency_members);
  assert (select count(*)=1 from public.agent_profiles);
  assert (select count(*)=0 from public.billing_accounts);
  assert not has_table_privilege('authenticated','public.agency_members','truncate');
  assert not has_table_privilege('authenticated','public.agency_invitations','select');
  assert not has_table_privilege('authenticated','public.team_events','select');
  assert not has_function_privilege('anon','public.join_team(uuid,text,uuid,integer)','execute');
  assert not has_function_privilege('authenticated','public.manage_team(uuid,uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.team_roster(uuid,uuid,text,text,integer)','execute');
  begin update public.agency_members set role='owner'; assert false; exception when insufficient_privilege then null; end;
  begin insert into public.agencies(name,slug) values('bad','bad'); assert false; exception when insufficient_privilege then null; end;
  begin insert into public.agent_profiles(agency_id,name) values(a,'bad'); assert false; exception when insufficient_privilege then null; end;
  begin update public.listings set status='archived' where agency_id=a; assert false; exception when insufficient_privilege then null; end;
  begin update public.agency_contacts set archived_at=now() where agency_id=a; assert false; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$
begin
  assert (select count(*)=0 from public.billing_usage_events);
  begin update public.agency_members set role='owner'; assert false; exception when insufficient_privilege then null; end;
  update public.listings set status='archived' where agency_id='10000000-0000-4000-8000-000000000001';
  assert found;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$
begin
  assert (select count(*)=1 from public.billing_accounts);
  assert (select count(*)=1 from public.billing_usage_events);
end $$;
reset role;
do $$
begin
  begin delete from auth.users where id='00000000-0000-4000-8000-000000000001'; assert false; exception when sqlstate 'PT409' then null; end;
  assert (select revoked_at is null from public.agency_invitations where token_hash='member');
  assert (select revoked_at is not null from public.agency_invitations where token_hash='admin');
end $$;

set local role service_role;
do $$
declare
  a uuid:='10000000-0000-4000-8000-000000000001'; b uuid:='10000000-0000-4000-8000-000000000002';
  boss public.agency_members; manager public.agency_members; staff public.agency_members; external public.agency_members;
  pending uuid; admin_invite uuid; other uuid; person uuid:='00000000-0000-4000-8000-000000000006';
  agent uuid; foreign_agent uuid; grant_id uuid;
  auth1 jsonb; auth2 jsonb; auth4 jsonb; recipient jsonb; input jsonb; invite jsonb;
  link uuid:=gen_random_uuid(); report uuid:=gen_random_uuid(); version uuid:=gen_random_uuid(); stopped timestamptz;
begin
  select * into boss from public.agency_members where agency_id=a and role='owner';
  select * into manager from public.agency_members where agency_id=a and role='admin';
  select * into staff from public.agency_members where agency_id=a and role='member';
  select * into external from public.agency_members where agency_id=b;
  select id into agent from public.agent_profiles where agency_id=a;
  select id into foreign_agent from public.agent_profiles where agency_id=b;
  auth1:=jsonb_build_object('actorMembership',boss.id,'actorRevision',1);
  auth2:=jsonb_build_object('actorMembership',manager.id,'actorRevision',1);
  auth4:=jsonb_build_object('actorMembership',external.id,'actorRevision',1);
  recipient:=jsonb_build_object('id',staff.id,'revision',1);
  assert (public.team_roster(boss.user_id,a)->>'total')::int=4;
  assert public.team_roster(boss.user_id,a)->'rows'->0->>'self'='true';
  assert public.team_roster(manager.user_id,a,'USER3','active')->>'total'='1';
  assert public.team_roster(manager.user_id,a,'','pending')->>'total'='1';
  assert public.team_roster(manager.user_id,a)::text not like '%token_hash%';
  begin perform public.team_roster(staff.user_id,a); assert false; exception when insufficient_privilege then null; end;
  begin perform public.team_roster(boss.user_id,b); assert false; exception when insufficient_privilege then null; end;
  begin perform public.manage_team(staff.user_id,a,'invite',auth1); assert false; exception when insufficient_privilege then null; end;
  begin perform public.manage_team(boss.user_id,a,'remove',auth1||jsonb_build_object('id',boss.id,'revision',1)); assert false; exception when insufficient_privilege then null; end;
  begin perform public.manage_team(boss.user_id,a,'remove',auth1||jsonb_build_object('id',external.id,'revision',1)); assert false; exception when sqlstate 'PT404' then null; end;
  begin perform public.manage_team(manager.user_id,a,'role',auth2||recipient||'{"role":"admin"}'); assert false; exception when insufficient_privilege then null; end;
  begin perform public.manage_team(boss.user_id,a,'link',auth1||recipient||jsonb_build_object('profileId',foreign_agent)); assert false; exception when sqlstate 'PT409' then null; end;
  perform public.manage_team(manager.user_id,a,'link',auth2||recipient||jsonb_build_object('profileId',agent));
  assert (select agent_profile_id=agent and role='member' and revision=2 from public.agency_members where id=staff.id);
  begin perform public.manage_team(manager.user_id,a,'remove',auth2||recipient); assert false; exception when sqlstate 'PT409' then null; end;
  begin perform public.manage_team(boss.user_id,a,'link',auth1||jsonb_build_object('id',boss.id,'revision',1,'profileId',agent)); assert false; exception when sqlstate 'PT409' then null; end;
  update public.agent_profiles set archived_at=now() where id=agent;
  assert (select agent_profile_id is null and role='member' and revision=3 from public.agency_members where id=staff.id);
  update public.agent_profiles set archived_at=null where id=agent;
  assert (select agent_profile_id is null from public.agency_members where id=staff.id);

  input:=jsonb_build_object('role','member','email',' User6@EXAMPLE.org ','profileId',agent,
    'attempt',gen_random_uuid(),'operationId',gen_random_uuid(),'hash',repeat('a',64));
  begin perform public.manage_team(manager.user_id,a,'invite',auth2||input||'{"role":"admin"}'); assert false; exception when insufficient_privilege then null; end;
  begin perform public.manage_team(boss.user_id,a,'invite',auth1||input||'{"role":"owner"}'); assert false; exception when insufficient_privilege then null; end;
  invite:=public.manage_team(manager.user_id,a,'invite',auth2||input);
  pending:=(invite->>'id')::uuid;
  assert invite->>'email'='user6@example.org';
  assert public.manage_team(manager.user_id,a,'invite',auth2||input)->>'duplicate'='true';
  begin perform public.manage_team(boss.user_id,a,'invite',auth1||input); assert false; exception when sqlstate 'PT409' then null; end;
  other:=(public.manage_team(external.user_id,b,'invite',auth4||input||jsonb_build_object('profileId',null,'hash',repeat('b',64)))->>'id')::uuid;
  recipient:=jsonb_build_object('id',pending,'revision',1,'attempt',gen_random_uuid(),'operationId',gen_random_uuid(),'hash',repeat('c',64));
  begin perform public.manage_team(boss.user_id,a,'resend',auth1||recipient); assert false; exception when sqlstate 'PT429' then null; end;
  update public.agency_invitations set issued_at=now()-interval '15 days',expires_at=now()-interval '1 day' where id=pending;
  assert public.team_roster(boss.user_id,a,'','expired')->>'total'='1';
  begin perform public.join_team(person,repeat('a',64),pending,1); assert false; exception when sqlstate 'PT410' then null; end;
  perform public.manage_team(boss.user_id,a,'resend',auth1||recipient);
  begin perform public.manage_team(boss.user_id,a,'cancel',auth1||recipient); assert false; exception when sqlstate 'PT409' then null; end;
  begin perform public.join_team(person,repeat('a',64),pending,1); assert false; exception when sqlstate 'PT410' then null; end;
  begin perform public.join_team(person,repeat('c',64),other,2); assert false; exception when sqlstate 'PT410' then null; end;
  begin perform public.join_team(staff.user_id,repeat('c',64),pending,2); assert false; exception when insufficient_privilege then null; end;
  begin perform public.join_team(person,repeat('c',64),pending,1); assert false; exception when sqlstate 'PT409' then null; end;
  assert public.join_team(person,repeat('c',64),pending,2)=a;
  assert public.join_team(person,repeat('c',64),pending,2)=a;
  assert (select count(*)=1 from public.team_events where action='join');
  select id into grant_id from public.agency_members where user_id=person and role='member' and agent_profile_id=agent;
  assert grant_id is not null;
  begin perform public.join_team(person,repeat('b',64),other,1); assert false; exception when sqlstate 'PT409' then null; end;
  insert into public.digital_proposal_links values(link,a,report,version,null);
  begin perform public.team_revoke_proposal(staff.user_id,staff.id,b,report,link,version); assert false; exception when insufficient_privilege then null; end;
  begin perform public.team_revoke_proposal(person,grant_id,a,gen_random_uuid(),link,version); assert false; exception when sqlstate 'PT404' then null; end;
  stopped:=public.team_revoke_proposal(person,grant_id,a,report,link,gen_random_uuid());
  assert public.team_revoke_proposal(person,grant_id,a,report,null,version)=stopped;
  assert (select count(*)=1 from public.team_events where action='revoke');
  perform public.manage_team(manager.user_id,a,'remove',auth2||jsonb_build_object('id',grant_id,'revision',1));
  assert (select count(*)=1 from public.agent_profiles where id=agent);
  begin perform public.join_team(person,repeat('b',64),other,1); assert false; exception when sqlstate 'PT410' then null; end;
  begin perform public.join_team(person,repeat('c',64),pending,2); assert false; exception when sqlstate 'PT410' then null; end;
  begin perform public.team_revoke_proposal(person,grant_id,a,report,link,version); assert false; exception when insufficient_privilege then null; end;
  begin perform public.team_publish_proposal(person,grant_id,a,report,1,'{}','a','b','c',1,now(),now(),now()); assert false; exception when insufficient_privilege then null; end;

  input:=input||jsonb_build_object('email','user5@example.org','hash',repeat('d',64),'operationId',gen_random_uuid());
  pending:=(public.manage_team(manager.user_id,a,'invite',auth2||input)->>'id')::uuid;
  begin perform public.join_team('00000000-0000-4000-8000-000000000005',repeat('d',64),pending,1); assert false; exception when insufficient_privilege then null; end;
  recipient:=jsonb_build_object('id',manager.id,'revision',1);
  begin perform public.manage_team(boss.user_id,a,'ownership',auth1||recipient||'{"role":"owner"}'); assert false; exception when insufficient_privilege then null; end;
  perform public.manage_team(boss.user_id,a,'ownership',auth1||recipient||'{"role":"owner","verified":true}');
  begin perform public.manage_team(manager.user_id,a,'remove',auth2||recipient); assert false; exception when sqlstate 'PT409' then null; end;
  -- A co-owner may invite an Admin. Demotion only revokes their elevated invitation.
  admin_invite:=(public.manage_team(manager.user_id,a,'invite',auth2||input||jsonb_build_object(
    'role','admin','actorRevision',2,'email','user7@example.org','profileId',null,
    'hash',repeat('e',64),'operationId',gen_random_uuid()))->>'id')::uuid;
  perform public.manage_team(boss.user_id,a,'ownership',auth1||recipient||'{"role":"admin","verified":true,"revision":2}');
  assert (select revoked_at is not null from public.agency_invitations where id=admin_invite);
  assert (select revoked_at is null from public.agency_invitations where id=pending);
  admin_invite:=(public.manage_team(boss.user_id,a,'invite',auth1||input||jsonb_build_object(
    'role','admin','email','user8@example.org','profileId',null,
    'hash',repeat('f',64),'operationId',gen_random_uuid()))->>'id')::uuid;
  begin perform public.manage_team(manager.user_id,a,'cancel',auth2||jsonb_build_object('actorRevision',3,'id',admin_invite,'revision',1)); assert false; exception when insufficient_privilege then null; end;
  begin perform public.manage_team(manager.user_id,a,'resend',auth2||jsonb_build_object('actorRevision',3,'id',admin_invite,'revision',1)); assert false; exception when insufficient_privilege then null; end;
  perform public.manage_team(boss.user_id,a,'cancel',auth1||jsonb_build_object('id',admin_invite,'revision',1));
  begin perform public.join_team('00000000-0000-4000-8000-000000000008',repeat('f',64),admin_invite,1); assert false; exception when sqlstate 'PT410' then null; end;
  perform public.manage_team(boss.user_id,a,'role',auth1||recipient||'{"role":"member","revision":3}');
  assert (select revoked_at is not null from public.agency_invitations where id=pending);
  begin update public.agency_members set role='admin' where id=boss.id; assert false; exception when sqlstate 'PT409' then null; end;
  -- An old membership ID cannot target a rejoined user.
  update public.agency_invitations set issued_at=now()-interval '2 minutes' where id=other;
  perform public.manage_team(external.user_id,b,'resend',auth4||jsonb_build_object(
    'id',other,'revision',1,'attempt',gen_random_uuid(),'operationId',gen_random_uuid(),'hash',repeat('0',64)));
  assert public.join_team(person,repeat('0',64),other,2)=b;
  begin perform public.manage_team(boss.user_id,a,'remove',auth1||jsonb_build_object('id',grant_id,'revision',1)); assert false; exception when sqlstate 'PT404' then null; end;
  perform public.manage_team(external.user_id,b,'remove',auth4||jsonb_build_object('id',(select id from public.agency_members where user_id=person),'revision',1));
  begin perform public.start_office(staff.user_id,'{"name":"No","slug":"no"}'); assert false; exception when unique_violation then null; end;
  assert not exists(select from public.agencies where slug='no');
  assert public.start_office(person,'{"name":"New","slug":"new"}')->>'slug'='new';
  assert (select role='owner' from public.agency_members where user_id=person);
  insert into public.agency_members(agency_id,user_id,role)
    select a,('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'member' from generate_series(10,40) i;
  assert jsonb_array_length(public.team_roster(boss.user_id,a,'','active')->'rows')=25;
  assert jsonb_array_length(public.team_roster(boss.user_id,a,'','active',25)->'rows')=9;
end $$;
reset role;
rollback;
