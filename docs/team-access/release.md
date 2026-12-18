# StayPack Team access · Release checklist

**All offices can invite teammates.** Before inviting someone, check that they can work with every client record in the office. A Member can see and edit all office contacts and appraisals and can publish, update and stop sharing teammates’ proposals. Offices with private portfolios or approval requirements need a narrower model before onboarding.

## What staff will see

| Workspace access | Agent profiles |
| --- | --- |
| Controls who can sign in to an office. One office per account. | Controls who appears on a proposal. A profile can exist without a login. |
| Marketing staff can prepare work without a profile. An office administrator can manage staff if granted Admin. | Managers can invite from an active agent profile, or link an existing teammate. A matching email is only a suggestion. |
| Removing access cancels invitations issued by that teammate. It keeps office work, existing client links and public profiles. | A manager can link one active profile to one login. New proposals preselect it unless already configured. Saved drafts and published snapshots retain the selected agents. Archiving clears the preference and leaves the login active. |

**Member** does the shared work. **Admin** can also manage Members, archive and restore shared work, edit profiles and manage agency settings. **Owner** can also manage Admins, confirm a co-owner change with their password and manage billing when enabled. An existing Admin can become a co-owner. The new Owner can then change or remove the departing Owner. No one changes their own role. A human owner must remain.

For an existing account, open its row in **Team → Workspace access** and choose **Link agent profile**. For an agent who needs a new account, open **Team → Agent profiles → Invite to StayPack**. Review the address, profile and role before sending. A matched profile remains optional. A person can always choose a different agent for an individual proposal.

After a departure, check live proposals, public contact details and outstanding enquiries separately. Stop sharing any link that should no longer work. Downloads already held by clients cannot be recalled.

## Before approving a release

1. Confirm that the office principal accepts shared access and the changes to billing, archive and management permissions. Billing remains disabled.
2. Use the existing authorised StayPacks connection for project `qmtfugaeujeikyegoxwi`. Compare deployed objects with [the migration](../../supabase/migrations/20261217034000_team_access.sql). Review all membership and agent policies and browser grants, especially policies added outside migrations. Verify a recoverable backup and the ability to temporarily stop old Team writes.
3. Check every active office has an identified Owner with a verified, usable password. Resolve unexplained ownership gaps with the principal. Review pending Admin invitations and ambiguous legacy issuers. These invitations will be revoked at cutover and must be issued again by an eligible manager. Existing roles are preserved. No automatic profile links are created.
4. Verify Supabase email confirmation, PKCE callback allowlisting on `https://staypack.app/callback` and the return to `/join`. Verify sender domain, limits, bounce handling and that email link tracking is disabled for invitation links. Check that request logs, analytics and tracing redact the invitation path, credentials and cookies.
5. Use the standard GitHub checks and synthetic browser preview. The preview contains fictional people and cannot verify live Auth, R2 or mail. Never add production credentials or connect a branch preview to a Supabase project.

The first two checks should find no staffed offices missing an Owner and no duplicate open invitations. Review offices without any members separately. They can still hold published reports. Preserve their records until the principal confirms ownership. Use a privileged read-only session without exporting personal data.

```sql
select count(*) as staffed_offices_without_owner from public.agencies a
where exists (select 1 from public.agency_members m where m.agency_id=a.id)
  and not exists (select 1 from public.agency_members m where m.agency_id=a.id and m.role='owner');

select count(*) as duplicate_open_addresses from (
  select agency_id, lower(btrim(email)) from public.agency_invitations
  where accepted_at is null and revoked_at is null
  group by 1,2 having count(*)>1
) d;

select count(distinct a.id) as offices_without_members, count(r.id) as reports,
  count(r.id) filter (where r.status='published') as marked_published
from public.agencies a left join public.reports r on r.agency_id=a.id
where not exists (select 1 from public.agency_members m where m.agency_id=a.id);

select m.role, count(*) as accounts, count(*) filter (where u.email_confirmed_at is null) as unverified
from public.agency_members m join auth.users u on u.id=m.user_id group by m.role;

select i.role, count(*) as pending,
  count(*) filter (where i.role='admin' or m.id is null) as to_reissue
from public.agency_invitations i left join public.agency_members m
  on m.user_id=i.invited_by and m.agency_id=i.agency_id
  and m.created_at<=i.created_at and m.role in ('admin','owner')
where i.accepted_at is null and i.revoked_at is null and i.expires_at>now()
group by i.role;
```

## Initial database cutover

This procedure applies once when upgrading the legacy membership schema. Skip it for offices joining after the migration and for configuration-only releases.

1. Keep `TEAM_INVITE_OFFICES` empty. Pause legacy `/api/team/*` writes including acceptance and new agency creation during the transition. Drain requests from the old Worker. Prevent old service-role code from issuing or accepting grants after the migration. The new send switch alone does not stop an older Worker.
2. Apply the SQL transaction once with the authorised database release process. Confirm PostgREST recognises the new functions. Verify direct browser membership writes and invitation reads are denied. Inspect the policy and Owner counts again.
3. Release both Workers through the normal reviewed main workflow. Never deploy this app against an unmigrated database. Verify sign-in, the Team pages, create-office flow and draft save, upload, publish, update, PDF and revocation with sanctioned test accounts. Confirm legacy proposals still load and the private print route remains private. Reopen management traffic only on the compatible version.
4. Confirm the app Worker has `RESEND_API_KEY` and a verified `TEAM_INVITE_FROM_EMAIL`. The [production configuration](../../wrangler.app.jsonc) sets `TEAM_INVITE_OFFICES` to `*` for every office. Keep customer-delivery schedules off. After permission to send, use a controlled recipient to test new and existing accounts, switching accounts, verification, cancellation and a replaced link. Confirm the mail provider accepted the request and the recipient actually received it.
5. Test a removed Member in a second tab and with a stale request. Confirm they cannot save, attach, publish, revoke, read new private data or use the old invitation. Confirm their previously published proposal remains accessible until stopped. Review `team_events` and the invitation delivery state.

A new invitation or resend is valid for 14 days. A resend invalidates the earlier link. The browser handoff lasts one hour. Reopen the latest email if it expires. If two tabs have different invitations, only the invitation matching the current handoff can be accepted. A delivery state of `accepted` means the provider accepted the request. It does not prove delivery. Failed or uncertain sends remain visible to managers. Wait at least 60 seconds before resending to the same address. The service also limits sends by actor and office over one hour.

## Recovery

Set `TEAM_INVITE_OFFICES` to an empty string on the app Worker to stop issuing links. The next deployment restores the [versioned setting](../../cloudflare/ENVIRONMENT.md). This leaves membership checks, removals, cancellation and outstanding valid links operational. If the issue affects acceptance or grants, pause those endpoints at the edge and explicitly revoke affected invitations. Keep a verified Owner able to remove access. Preserve history, valid removals and link revocations. Roll forward with a compatible build and repeat the checks. Do not restore the old membership API against the new schema or enable Netlify as a routine rollback.

## Local verification

- Run `npm run lint`, `npx tsc --noEmit`, `npm test` and `node --test scripts/ci/*.test.mjs`.
- Run `node scripts/ci/test-database.mjs` against a fresh disposable PostgreSQL 17 database using [the CI setup](../../cloudflare/CI.md). It exercises both the original membership policies and the real proposal functions. The tests create fixture roles. Never point them at hosted Supabase.
- Build the synthetic branch artifact with `scripts/ci/build.mjs` and run `npx playwright test --config playwright.ci.config.ts`. The new screens are `team`, `team-admin`, `team-member`, `team-profile` and `team-solo` in the existing mock session.
- The roster uses 25-person pages with search and status filters. Profile selection uses the active office directory. This release does not include a multi-office switcher, private listings, custom permissions, automatic agent creation or a second-person approval queue.

## Review evidence

Checked the implementation on `codex/team-access` based on `a53f2a4`. Require passing CI on the final commit before release.

| Check | Local result |
| --- | --- |
| TypeScript, ESLint and Git whitespace | Passed. ESLint reported 45 warnings in unchanged files. |
| Vitest | 2,588 passed across 327 files. Six opt-in integration cases skipped. |
| Container, CI and release checks | Passed. Release checks included 77 Node tests and 48 focused Vitest cases that overlap the main suite. |
| PostgreSQL 17 | Passed the migration upgrade, policy, role, invitation, profile, billing, onboarding, attachment, draft and publication assertions. |
| Simultaneous database sessions | Seven local races passed. Covered duplicate acceptance, onboarding versus acceptance, competing offices, resend versus cancel, acceptance versus cancel, mutual Owner demotion and concurrent Auth account deletion. |
| Chromium | 52 passed, including nine Team scenarios and the existing appraisal, marketing, settings and document checks. The Team list and invitation dialog fit widths of 320, 390, 768 and 1,440 pixels. |
| Local Supabase Auth, PostgREST and PostgreSQL 17 | Two independent browser sessions completed invitation, sign-up, email verification, explicit acceptance, role changes and removal. A returning account rejoined as a Member without its previous privileges. A wrong password blocked an ownership change. Both promotion and demotion with the correct password preserved the requesting Owner’s session. |
| daisyUI Blueprint MCP | Inspector passed after review of the rendered Team components. Its static scan warned about component detection and primary colour use. The app uses the existing `du-` prefix and the main invitation action retains its brand colour. |
| Builds | Synthetic branch preview passed. Both Workers also compiled through the production build path in a separate copy with a dummy public key. That copy is for compilation checks only. |

The skipped integration cases require R2, country-specific account data, live AU and US appraisal flows, live digital proposal services and Stripe sandbox settings. Local invitation and confirmation mail went to Mailpit. The hosted schema was inspected read-only. Verify the hosted callback, sender, inbox delivery and PDF rendering during the approved release.
