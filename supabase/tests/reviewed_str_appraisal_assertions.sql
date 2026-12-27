-- Disposable workspace fixtures only.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
declare
  agency uuid := '20000000-0000-4000-8000-000000000001';
  property_id uuid := '30000000-0000-4000-8000-000000000001';
  draft_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  rejected_id uuid := gen_random_uuid();
  customer jsonb := '{"mode":"named","name":"Jules Example","email":"jules@example.test"}';
  original jsonb;
  reviewed jsonb;
  cleared jsonb;
begin
  assert not has_function_privilege('anon','public.create_reviewed_str_appraisal(uuid,uuid,uuid,text,jsonb,jsonb)','execute');
  select to_jsonb(l) into strict original from public.listings l where id=property_id;
  reviewed := jsonb_build_object('version',1,'listing',original ||
    '{"hero_image_url":"/cover.jpg","selected_image_urls":["/kitchen.jpg","/cover.jpg"]}'::jsonb);
  cleared := jsonb_build_object('version',1,'photosCleared',true,'listing',original ||
    '{"hero_image_url":null,"selected_image_urls":[]}'::jsonb);
  perform public.create_reviewed_str_appraisal(agency,property_id,draft_id,'classic-detailed',customer,reviewed);
  perform public.create_reviewed_str_appraisal(agency,property_id,draft_id,'classic-detailed',customer,reviewed);
  assert (select count(*)=1 from public.agency_contacts where email='jules@example.test');
  assert (select inputs_json=reviewed and recipient_name='Jules Example' from public.str_appraisals where report_id=draft_id);
  assert (select status='draft' and final_report_json is null from public.reports where id=draft_id);
  begin
    perform public.create_reviewed_str_appraisal(agency,property_id,draft_id,'classic-detailed',customer,cleared);
    assert false, 'A changed retry replaced the snapshot';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.create_reviewed_str_appraisal(agency,property_id,rejected_id,'classic-detailed',customer,
      jsonb_set(reviewed,'{listing,updated_at}','"2000-01-01T00:00:00Z"'));
    assert false, 'A stale listing revision was accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.create_reviewed_str_appraisal(agency,property_id,rejected_id,'classic-detailed',customer,
      jsonb_set(reviewed,'{listing,hero_image_url}','"/unselected.jpg"'));
    assert false, 'An unselected cover was accepted';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.create_reviewed_str_appraisal(agency,property_id,'40000000-0000-4000-8000-000000000001','classic-detailed','{"mode":"general"}',reviewed);
    assert false, 'A pre-existing legacy report was modified';
  exception when sqlstate 'PT409' then null; end;
  assert not exists(select from public.reports where id=rejected_id);
  perform public.create_reviewed_str_appraisal(agency,property_id,second_id,'classic-detailed','{"mode":"general"}',cleared);
  assert (select inputs_json=cleared from public.str_appraisals where report_id=second_id);
  assert (select inputs_json=reviewed from public.str_appraisals where report_id=draft_id);
  assert (select to_jsonb(l)=original from public.listings l where id=property_id);
  assert (select final_report_json->>'fixture'='unchanged' from public.reports where id='40000000-0000-4000-8000-000000000001');
  perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
  assert not exists(select from public.appraisals where report_id=draft_id);
  begin
    perform public.create_reviewed_str_appraisal(agency,property_id,rejected_id,'classic-detailed',customer,reviewed);
    assert false, 'Another agency was able to create a draft';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
