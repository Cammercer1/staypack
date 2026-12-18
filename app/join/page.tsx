import Link from "next/link";
import { cookies } from "next/headers";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { AcceptInvitationButton } from "@/components/team/AcceptInvitationButton";
import { AuthLayout } from "@/components/app-shell/AuthLayout";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthContext } from "@/lib/auth/requireUser";
import { roleName, roles } from "@/lib/auth/permissions";
import {
  getInvitationByToken,
  invitationIsAcceptable,
  normalizeInvitationEmail,
} from "@/lib/team/invitations";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function JoinAgencyPage() {
  const token = (await cookies()).get("sp-invitation")?.value;
  const invite = token ? await getInvitationByToken(createAdminClient(), token) : null;
  const { user } = await getAuthContext();
  const active = invite && invitationIsAcceptable(invite);
  const match =
    active &&
    user?.email &&
    normalizeInvitationEmail(user.email) === normalizeInvitationEmail(invite.email);
  const login = "/login?next=%2Fjoin";
  return (
    <AuthLayout highlight="Join" title="your team." description="Review your invitation to StayPack.">
      <div
        data-theme="staypack-workspace"
        className="space-y-5 rounded-2xl border border-base-300 bg-base-100 p-6 shadow-xs md:p-8"
      >
        {!active ? (
          <>
            <h2 className="font-display text-3xl">Invitation unavailable</h2>
            <p>
              Open the latest invitation email in this browser. If the link has expired, been cancelled
              or already used, ask your office manager for a new one.
            </p>
            <Link className="du-btn du-btn-outline min-h-11" href="/dashboard">
              Go to StayPack
            </Link>
          </>
        ) : !user ? (
          <>
            <p>
              Sign in with the invited address, {invite.email[0]}•••@{invite.email.split("@")[1]}, to
              review your access.
            </p>
            <div className="grid gap-3">
              <Link href={login} className="du-btn du-btn-primary min-h-11">
                Sign in
              </Link>
              <Link href="/signup?next=%2Fjoin" className="du-btn du-btn-outline min-h-11">
                Create account
              </Link>
            </div>
          </>
        ) : !match ? (
          <>
            <p className="[overflow-wrap:anywhere]">
              You’re signed in as {user.email}. Switch to the account that received this invitation.
            </p>
            <LogoutButton redirectTo={login} />
          </>
        ) : !user.email_confirmed_at ? (
          <p>Verify your email address, then open this invitation again.</p>
        ) : (
          <>
            <h2 className="font-display text-3xl [overflow-wrap:anywhere]">{invite.agency?.name}</h2>
            <p className="break-all text-sm">Joining as {user.email}</p>
            <div className="rounded-xl bg-base-200 p-4">
              <strong>{roleName[invite.role]}</strong>
              <p className="mt-2 text-sm">
                {roles.member} {invite.role === "admin" && roles.admin}
              </p>
            </div>
            {invite.profile && (
              <p className="text-sm [overflow-wrap:anywhere]">
                New proposals will start with {invite.profile.name} selected. You can change this on each
                proposal.
              </p>
            )}
            <AcceptInvitationButton
              id={invite.id}
              revision={invite.revision}
              office={invite.agency?.name ?? "office"}
            />
          </>
        )}
      </div>
    </AuthLayout>
  );
}
