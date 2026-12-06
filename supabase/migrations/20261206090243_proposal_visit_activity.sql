-- Read activity through the caller's existing agency membership policies.
-- Each page uses the same upper time bound so new events cannot move visits
-- between pages while an agent is reviewing the history.
create function public.proposal_visit_activity(
  p_agency_id uuid, p_report_id uuid, p_version_id uuid, p_since timestamptz,
  p_through timestamptz, p_offset integer,
  p_target_version uuid default null, p_kind text default null, p_target text default null
) returns jsonb language sql stable security invoker set search_path = '' as $$
  with events as materialized (
    select id, link_id, session_id, version_id, kind, target, created_at
    from public.digital_proposal_events
    where agency_id = p_agency_id and report_id = p_report_id
      and (p_version_id is null or version_id = p_version_id)
      and (p_since is null or created_at >= p_since)
      and created_at <= p_through
  ), visits as (
    select link_id, session_id, min(created_at) as first_at, max(created_at) as last_at,
      count(*) as event_count, count(*) filter (where kind = 'page') as page_views,
      p_target is null or bool_or(version_id = p_target_version and kind = p_kind and target = p_target) as matches
    from events group by link_id, session_id
  ), visit_page as (
    select * from visits where matches order by last_at desc, link_id, session_id
    limit 5 offset greatest(0, p_offset)
  ), targets as (
    select version_id, kind, target, count(distinct (link_id, session_id)) as visits
    from events where kind in ('page', 'action', 'agreement', 'pdf', 'document')
    group by version_id, kind, target
  ), ranked as (
    select *, row_number() over (
      partition by (kind = 'page') order by visits desc, version_id, kind, target
    ) as rank from targets
  ), versions as (
    select id, created_at as "createdAt", row_number() over (order by created_at, id) as number
    from public.digital_proposal_versions where agency_id = p_agency_id and report_id = p_report_id
  )
  select jsonb_build_object(
    'versions', coalesce((select jsonb_agg(to_jsonb(v) order by number desc) from versions v), '[]'::jsonb),
    'visitCount', (select count(*) from visits),
    'matchingVisits', (select count(*) from visits where matches),
    'openCount', count(*) filter (where kind = 'open'),
    'fileClicks', count(*) filter (where kind in ('document', 'pdf')),
    'agreementClicks', count(*) filter (where kind = 'agreement'),
    'latest', (select jsonb_build_object('versionId', version_id, 'kind', kind, 'target', target, 'at', created_at)
      from events order by created_at desc, (kind <> 'open') desc, id desc limit 1),
    'targets', coalesce((select jsonb_agg(jsonb_build_object(
        'versionId', version_id, 'kind', kind, 'target', target, 'visits', visits
      ) order by rank, kind) from ranked where rank <= 8), '[]'::jsonb),
    'visits', coalesce((select jsonb_agg(jsonb_build_object(
        'firstAt', v.first_at, 'lastAt', v.last_at, 'eventCount', v.event_count, 'pageViews', v.page_views,
        'events', (select jsonb_agg(to_jsonb(detail) order by detail.at, (detail.kind <> 'open'), detail.id)
          from (
            select e.id, e.version_id as "versionId", e.kind, e.target, e.created_at as at
            from events e where e.link_id = v.link_id and e.session_id = v.session_id
            -- Keep the selected action visible even in a visit longer than the detail limit.
            order by (p_target is not null and e.version_id = p_target_version and e.kind = p_kind and e.target = p_target) desc,
              e.created_at desc, (e.kind <> 'open') desc, e.id desc limit 80
          ) detail)
      ) order by v.last_at desc, v.link_id, v.session_id) from visit_page v), '[]'::jsonb)
  ) from events;
$$;

revoke all on function public.proposal_visit_activity(uuid,uuid,uuid,timestamptz,timestamptz,integer,uuid,text,text) from public, anon;
grant execute on function public.proposal_visit_activity(uuid,uuid,uuid,timestamptz,timestamptz,integer,uuid,text,text) to authenticated, service_role;
notify pgrst, 'reload schema';
