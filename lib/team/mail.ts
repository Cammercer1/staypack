import "server-only";
import { buildInviteUrl, type TeamInviteRole } from "./invitations";
import { teamInvitationEmail } from "@/lib/email/account";

export function invitesAvailable(agencyId: string) {
  const offices = process.env.TEAM_INVITE_OFFICES?.split(",").map((x) => x.trim());
  return Boolean(
    process.env.RESEND_API_KEY &&
      process.env.TEAM_INVITE_FROM_EMAIL?.trim() &&
      process.env.STAYPACK_BRANCH_PREVIEW !== "1" &&
      (offices?.includes("*") || offices?.includes(agencyId)),
  );
}

// The bearer token must never enter a log, a queue, a database row or a manager response.
export async function sendTeamInvite(input: {
  agency: string;
  email: string;
  role: TeamInviteRole;
  attempt: string;
  token: string;
}) {
  try {
    const message = teamInvitationEmail(input.agency, input.role, buildInviteUrl(input.token));
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // Workers supports manual redirects. Never forward the bearer token to a redirect target.
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.attempt,
      },
      body: JSON.stringify({ from: process.env.TEAM_INVITE_FROM_EMAIL?.trim(), to: [input.email], ...message }),
    });
    return response.ok ? "accepted" : response.status >= 500 ? "unknown" : "failed";
  } catch {
    return "unknown";
  }
}
