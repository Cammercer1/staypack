-- Run the new server wrappers against the real stable-link and history functions.
begin;
set local role service_role;
do $$
declare
  office uuid:='20000000-0000-4000-8000-000000000001';
  report uuid:='40000000-0000-4000-8000-000000000001';
  person public.agency_members;
  report_stamp timestamptz; listing_stamp timestamptz; appraisal_stamp timestamptz;
  receipt jsonb; link uuid; version uuid; stopped timestamptz;
begin
  select * into strict person from public.agency_members where agency_id=office limit 1;
  select r.updated_at,l.updated_at,a.updated_at into report_stamp,listing_stamp,appraisal_stamp
    from public.reports r join public.listings l on l.id=r.listing_id join public.str_appraisals a on a.report_id=r.id where r.id=report;
  perform public.team_attach_proposal(person.user_id,person.id,office,report,gen_random_uuid(),'Sample.pdf',1024);
  assert exists(select from public.digital_proposal_attachments where name='Sample.pdf' and storage_path=office::text||'/'||report::text||'/'||id::text||'.pdf');
  receipt:=public.team_publish_proposal(person.user_id,person.id,office,report,1,'{"version":1,"fixture":"B"}',
    repeat('d',64),repeat('c',64),repeat('d',64),1,report_stamp,listing_stamp,appraisal_stamp);
  link:=(receipt->>'link_id')::uuid;
  version:=(receipt->>'id')::uuid;
  assert link='73000000-0000-4000-8000-000000000001' and version='72000000-0000-4000-8000-000000000002';
  assert (select count(*)=2 from public.digital_proposal_link_versions where link_id=link);
  assert (select count(*)=1 from public.team_events where action='publish' and actor_id=person.user_id and target_id=link);
  stopped:=public.team_revoke_proposal(person.user_id,person.id,office,report,link,gen_random_uuid());
  assert stopped is not null and stopped=public.team_revoke_proposal(person.user_id,person.id,office,report,link,version);
  assert (select count(*)=1 from public.team_events where action='revoke' and actor_id=person.user_id and target_id=link);
  assert exists(select from public.digital_proposal_links where report_id=report and revoked_at is null);
  assert (select count(*)=2 from public.digital_proposal_versions where report_id=report and revoked_at is null);
  receipt:=public.team_save_proposal(person.user_id,person.id,office,report,1,'{"version":1,"fixture":"new draft"}');
  assert receipt->>'revision'='2' and receipt->'draft_json'->>'fixture'='new draft';
  delete from public.agency_members where id=person.id;
  begin perform public.team_save_proposal(person.user_id,person.id,office,report,2,'{}'); assert false; exception when insufficient_privilege then null; end;
  begin perform public.team_attach_proposal(person.user_id,person.id,office,report,gen_random_uuid(),'Denied.pdf',1234); assert false; exception when insufficient_privilege then null; end;
  assert not exists(select from public.digital_proposal_attachments where name='Denied.pdf');
end $$;
rollback;
