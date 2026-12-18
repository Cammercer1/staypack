import "server-only";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getInvitationByToken, invitationIsAcceptable } from "./invitations";

export async function getCurrentInvitation() {
  const token = (await cookies()).get("sp-invitation")?.value;
  if (!token) return null;
  const invitation = await getInvitationByToken(createAdminClient(), token);
  return invitationIsAcceptable(invitation) ? invitation : null;
}

export function invitationEmailHint(email: string) {
  return `${email[0]}•••@${email.split("@")[1]}`;
}
