import "server-only";
import { buildInviteUrl, type TeamInviteRole } from "./invitations";
import { roleName } from "@/lib/auth/permissions";

export function invitesAvailable(agencyId: string) {
  const offices = process.env.TEAM_INVITE_OFFICES?.split(",").map((x) => x.trim());
  return Boolean(
    process.env.RESEND_API_KEY &&
      process.env.DELIVERY_FROM_EMAIL &&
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
  const name = input.agency.replace(/[\r\n]+/g, " ").slice(0, 120);
  const url = buildInviteUrl(input.token);
  const role = roleName[input.role];
  const escape = (value: string) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const intro = `Join ${name} on StayPack as ${role === "Admin" ? "an" : "a"} ${role}. You’ll have access to all office contacts and appraisals.`;
  const footer = "This invitation expires in 14 days. If you weren’t expecting it, ignore this email.";
  try {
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
      body: JSON.stringify({
        from: process.env.DELIVERY_FROM_EMAIL,
        to: [input.email],
        subject: `You’re invited to ${name} on StayPack`,
        text: `${intro}\n\nReview invitation\n${url}\n\n${footer}`,
        html: `<p>${escape(intro)}</p><p><a href="${escape(url)}">Review invitation</a></p><p>${footer}</p>`,
      }),
    });
    return response.ok ? "accepted" : response.status >= 500 ? "unknown" : "failed";
  } catch {
    return "unknown";
  }
}
