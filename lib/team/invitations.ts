import { createHash, randomBytes } from "crypto";
import { getSiteUrl } from "@/lib/env";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { AgencyRole } from "@/lib/types";

export type TeamInviteRole = Extract<AgencyRole, "admin" | "member">;

export type AgencyInvitationRow = {
  id: string;
  email: string;
  role: TeamInviteRole;
  revision: number;
  accepted_at: string | null;
  revoked_at: string | null;
  expires_at: string;
  agency: { name: string } | null;
  profile: { name: string } | null;
};

type AdminClient = ReturnType<typeof createAdminClient>;

export function normalizeInvitationEmail(email: string) {
  return email.trim().toLowerCase();
}

export function createInviteToken() {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function buildInviteUrl(token: string) {
  return `${getSiteUrl()}/join/${token}`;
}

export function isInvitationExpired(invitation: Pick<AgencyInvitationRow, "expires_at">) {
  return new Date(invitation.expires_at).getTime() <= Date.now();
}

export function invitationIsAcceptable(
  invitation: Pick<AgencyInvitationRow, "accepted_at" | "revoked_at" | "expires_at"> | null,
) {
  return Boolean(
    invitation && !invitation.accepted_at && !invitation.revoked_at && !isInvitationExpired(invitation),
  );
}

export async function getInvitationByToken(
  admin: AdminClient,
  token: string,
): Promise<AgencyInvitationRow | null> {
  const tokenHash = hashInviteToken(token);
  const { data, error } = await admin
    .from("agency_invitations")
    .select(
      "id,email,role,revision,accepted_at,revoked_at,expires_at,agency:agencies(name),profile:agent_profiles(name)",
    )
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    throw new Error("Unable to load the invitation.");
  }

  return data as unknown as AgencyInvitationRow | null;
}
