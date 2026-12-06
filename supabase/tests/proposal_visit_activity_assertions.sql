-- Disposable CI database. The earlier stable-link fixture supplies the versions.
begin;
insert into public.digital_proposal_events(id, agency_id, report_id, version_id, link_id, session_id, kind, target, created_at)
select gen_random_uuid(), k.agency_id, k.report_id, k.version_id, k.id,
  ('76000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid, 'page', 'appraisal',
  '2026-11-30 07:01+00'::timestamptz + n * interval '1 hour'
from public.digital_proposal_links k cross join generate_series(1,7) n
where k.id = '73000000-0000-4000-8000-000000000001';
insert into public.digital_proposal_events(id, agency_id, report_id, version_id, link_id, session_id, kind, target, created_at)
select gen_random_uuid(), k.agency_id, k.report_id, k.version_id, k.id,
  '76000000-0000-4000-8000-000000000007', e.kind, e.target, e.at
from public.digital_proposal_links k cross join (values
  ('agreement','contract','2026-11-30 14:04+00'::timestamptz),
  ('pdf','proposal','2026-11-30 14:06+00'::timestamptz),
  ('document','file','2026-12-01 15:00+00'::timestamptz)
) e(kind,target,at) where k.id = '73000000-0000-4000-8000-000000000001';

-- One long visit has a matching page followed by more actions than the detail limit.
insert into public.digital_proposal_events(id, agency_id, report_id, version_id, link_id, session_id, kind, target, created_at)
select gen_random_uuid(), k.agency_id, k.report_id, k.version_id, k.id,
  '76000000-0000-4000-8000-000000000008', 'page', 'long-visit-' || n,
  '2026-12-03 00:00+00'::timestamptz + n * interval '1 second'
from public.digital_proposal_links k cross join generate_series(0,85) n
where k.id = '73000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  agency uuid := '20000000-0000-4000-8000-000000000001';
  report uuid := '40000000-0000-4000-8000-000000000001';
  since_at timestamptz := '2026-11-30 00:00+00';
  through_at timestamptz := '2026-12-01 00:00+00';
  result jsonb;
begin
  assert not has_function_privilege('anon', 'public.proposal_visit_activity(uuid,uuid,uuid,timestamptz,timestamptz,integer,uuid,text,text)', 'execute');
  result := public.proposal_visit_activity(agency,report,null,since_at,through_at,0);
  assert result->>'visitCount' = '7' and result->>'openCount' = '0', 'Visits can have a page without an open';
  assert result->>'fileClicks' = '1' and result->>'agreementClicks' = '1', 'Counts must respect the fixed upper bound';
  assert result#>>'{latest,kind}' = 'pdf' and jsonb_array_length(result->'versions') = 2;
  assert jsonb_array_length(result->'visits') = 5 and result#>>'{visits,0,eventCount}' = '3';
  assert result#>>'{visits,0,events,0,kind}' = 'page' and result#>>'{visits,0,events,2,kind}' = 'pdf', 'Chronological actions and newest visits first';
  assert result->'targets' @> '[{"kind":"page","target":"appraisal","visits":7}]'::jsonb;
  result := public.proposal_visit_activity(agency,report,null,since_at,through_at,5);
  assert result->>'visitCount' = '7' and jsonb_array_length(result->'visits') = 2 and result#>>'{latest,kind}' = 'pdf';
  result := public.proposal_visit_activity(agency,report,null,since_at,through_at,0,'72000000-0000-4000-8000-000000000001','agreement','contract');
  assert result->>'matchingVisits' = '1' and result->>'visitCount' = '7' and result#>>'{visits,0,eventCount}' = '3',
    'Drilling into an exact target retains the whole visit and scoped overview';
  result := public.proposal_visit_activity(agency,report,'72000000-0000-4000-8000-000000000002',since_at,through_at,0);
  assert result->>'visitCount' = '0' and result->'visits' = '[]'::jsonb and result->'latest' = 'null'::jsonb;
  result := public.proposal_visit_activity(agency,'40000000-0000-4000-8000-000000000002',null,null,through_at,0);
  assert result->>'visitCount' = '0', 'Same-agency reports are isolated';
  result := public.proposal_visit_activity(agency,report,null,'2026-12-03','2026-12-04',0,'72000000-0000-4000-8000-000000000001','page','long-visit-0');
  assert result#>>'{visits,0,eventCount}' = '86' and jsonb_array_length(result#>'{visits,0,events}') = 80;
  assert result#>>'{visits,0,events,0,target}' = 'long-visit-0' and result#>>'{visits,0,events,79,target}' = 'long-visit-85',
    'A bounded drill-down shows both the matching action and the latest action';
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  result := public.proposal_visit_activity(agency,report,null,null,through_at,0);
  assert result->>'visitCount' = '0' and result->'versions' = '[]'::jsonb, 'RLS conceals events and version metadata from nonmembers';
end $$;
rollback;
