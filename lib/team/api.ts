import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAgencyMembership, getAuthContext } from "@/lib/auth/requireUser";
import { canManageRole, managesOffice } from "@/lib/auth/permissions";
import { requestOriginAllowed } from "@/lib/digital-proposals/requestOrigin";
import { privateJson } from "@/lib/str-appraisals/api";
import { createInviteToken, hashInviteToken } from "./invitations";
import { invitesAvailable, sendTeamInvite } from "./mail";
import { loadAgencyTeam } from "./loadTeam";

const target = { id: z.uuid(), revision: z.int().positive() };
const profileId = z.uuid().nullable();
const officeRole = z.enum(["member", "admin"]);
const send = { operationId: z.uuid() };
const query = z.object({
  search: z.string().max(254).default(""),
  state: z.enum(["active", "pending", "expired", "all"]).default("all"),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
const schemas = {
  invite: z.strictObject({
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    role: officeRole.default("member"),
    profileId: profileId.default(null),
    ...send,
  }),
  resend: z.strictObject({ ...target, ...send }),
  cancel: z.strictObject(target),
  role: z.strictObject({ ...target, role: officeRole }),
  link: z.strictObject({ ...target, profileId }),
  remove: z.strictObject(target),
  ownership: z.strictObject({
    ...target,
    role: z.enum(["owner", "admin", "remove"]),
    password: z.string().min(1).max(512),
  }),
};

export const forbidden = () =>
  privateJson({ error: "Your account doesn’t have permission for this action." }, 403);
export const signedOut = () => privateJson({ error: "Sign in to continue." }, 401);
export const unavailable = () =>
  privateJson({ error: "Unable to complete this action. Refresh and try again." }, 503);
export function teamError(error: { code: string; message: string }) {
  if (error.code === "42501") return forbidden();
  if (error.code === "23505")
    return privateJson(
      { error: "This account, invitation or agent is already in use. Refresh the list." },
      409,
    );
  if (["PT409", "PT404", "PT410", "PT429"].includes(error.code))
    return privateJson({ error: error.message }, Number(error.code.slice(2)));
  return unavailable();
}

export async function teamInput(request: Request) {
  if (
    !requestOriginAllowed(request) ||
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  )
    return;
  if (Number(request.headers.get("content-length")) > 4096) return;
  if (!request.body) return;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(4096);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > bytes.byteLength) {
        await reader.cancel();
        return;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    return;
  }
}

// Verify the current Owner with an isolated Auth client. Never replace the browser's session.
async function verifyOwner(email: string, actor: string, password: string) {
  const { createClient } = await import("@supabase/supabase-js");
  const auth = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  ).auth;
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error || !data.user) return false;
  await auth.signOut({ scope: "local" });
  return data.user.id === actor;
}

export async function teamRequest(request: Request, action: keyof typeof schemas | "list") {
  try {
    if (!requestOriginAllowed(request)) return forbidden();
    const { user } = await getAuthContext();
    if (!user) return signedOut();
    const member = await getAgencyMembership(user.id);
    if (!member || !managesOffice(member.role)) return forbidden();
    const { agency, role, membershipId, membershipRevision } = member;
    if (action === "list") {
      const params = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
      if (!params.success) return privateJson({ error: "Invalid filter." }, 400);
      const roster = await loadAgencyTeam(agency.id, user.id, params.data);
      return roster ? privateJson(roster) : forbidden();
    }
    const parsed = schemas[action].safeParse(await teamInput(request));
    if (!parsed.success)
      return privateJson({ error: "Check the email, role and selected person, then try again." }, 400);
    const data = parsed.data;
    if (action === "role" && role !== "owner") return forbidden();
    if ("email" in data && !canManageRole(role, data.role)) return forbidden();
    if (action === "remove" && "id" in data && data.id === membershipId) return forbidden();
    const sending = action === "invite" || action === "resend";
    if (sending && !invitesAvailable(agency.id))
      return privateJson({ error: "Email invitations are not enabled for this office." }, 503);
    const token = sending ? createInviteToken() : null;
    const attempt = randomUUID();
    let fields: Record<string, unknown> = data;
    if (action === "ownership") {
      const data = schemas.ownership.parse(parsed.data);
      if (role !== "owner" || data.id === membershipId || !user.email) return forbidden();
      if (!(await verifyOwner(user.email, user.id, data.password)))
        return privateJson({ error: "We couldn’t verify your password. Check it and try again." }, 403);
      fields = { id: data.id, revision: data.revision, role: data.role, verified: true };
    }
    const admin = createAdminClient();
    const result = await admin.rpc("manage_team", {
      p_actor: user.id,
      p_agency: agency.id,
      p_action: action,
      p_data: {
        ...fields,
        actorMembership: membershipId,
        actorRevision: membershipRevision,
        ...(token ? { attempt, hash: hashInviteToken(token) } : {}),
      },
    });
    if (result.error) return teamError(result.error);
    if (!token || result.data.duplicate)
      return privateJson({ success: true, duplicate: result.data.duplicate });
    const invite = result.data;
    const delivery = await sendTeamInvite({
      email: invite.email,
      role: invite.role,
      agency: agency.name,
      token,
      attempt,
    });
    const receipt = await admin
      .from("agency_invitations")
      .update({ delivery })
      .eq("agency_id", agency.id)
      .eq("id", invite.id)
      .eq("send_attempt", attempt)
      .select("id")
      .maybeSingle();
    return privateJson({ success: true, delivery: receipt.data ? delivery : "unknown" });
  } catch {
    return unavailable();
  }
}
