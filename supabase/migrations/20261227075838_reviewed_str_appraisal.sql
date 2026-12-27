-- The existing STR writer also serves calculators and managed delivery. Keep
-- that contract intact. Only the property finder supplies a reviewed snapshot.
begin;
create function public.create_reviewed_str_appraisal(
  p_agency_id uuid, p_listing_id uuid, p_report_id uuid, p_template_id text,
  p_recipient jsonb, p_inputs jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_existing public.str_appraisals;
  v_listing jsonb := p_inputs->'listing';
  v_selected jsonb := v_listing->'selected_image_urls';
  v_cover text := v_listing->>'hero_image_url';
begin
  if current_user <> 'service_role' and not public.is_agency_member(p_agency_id) then
    raise exception 'Agency access required' using errcode='42501';
  end if;
  if p_inputs->>'version' is distinct from '1'
    or v_listing->>'id' is distinct from p_listing_id::text
    or v_listing->>'agency_id' is distinct from p_agency_id::text
    or jsonb_typeof(v_selected) is distinct from 'array'
    or p_template_id is null or p_template_id like '%lease-appraisal%' or p_template_id like '%sales-appraisal%' then
    raise exception 'Invalid STR appraisal inputs' using errcode='22023';
  end if;
  if jsonb_array_length(v_selected)>25 or
    (v_cover is null and jsonb_array_length(v_selected)>0) or
    (v_cover is not null and (v_cover='' or not (v_selected ? v_cover))) then
    raise exception 'Invalid photo selection' using errcode='22023';
  end if;

  -- Use the same lock as create_str_appraisal before inspecting a retry.
  -- That writer checks listing, contact and recipient identity on every call.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_report_id::text,0));
  select * into v_existing from public.str_appraisals
    where agency_id=p_agency_id and report_id=p_report_id;
  if found then
    if v_existing.kind <> 'str' or v_existing.inputs_json is null
      or v_existing.inputs_json#>'{listing,selected_image_urls}' is distinct from v_selected
      or v_existing.inputs_json#>>'{listing,hero_image_url}' is distinct from v_cover then
      raise exception 'This draft already has a different photo selection. Open the saved draft to edit it.' using errcode='PT409';
    end if;
    return public.create_str_appraisal(p_agency_id,p_listing_id,p_report_id,p_template_id,p_recipient,'manual');
  end if;

  perform 1 from public.listings where id=p_listing_id and agency_id=p_agency_id
    and status='active' and updated_at=(v_listing->>'updated_at')::timestamptz for share;
  if not found then
    raise exception 'The property changed. Reopen the property and review the photos.' using errcode='PT409';
  end if;
  perform public.create_str_appraisal(p_agency_id,p_listing_id,p_report_id,p_template_id,p_recipient,'manual');
  update public.str_appraisals set inputs_json=p_inputs
    where report_id=p_report_id and agency_id=p_agency_id and kind='str' and inputs_json is null;
  if not found then
    raise exception 'Unable to save the reviewed property.' using errcode='PT409';
  end if;
  return p_report_id;
end;
$$;

revoke all on function public.create_reviewed_str_appraisal(uuid,uuid,uuid,text,jsonb,jsonb) from public,anon;
grant execute on function public.create_reviewed_str_appraisal(uuid,uuid,uuid,text,jsonb,jsonb) to authenticated,service_role;
commit;
