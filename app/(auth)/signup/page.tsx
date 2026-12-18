import { SignupForm } from "@/components/forms/SignupForm";
import { AuthLayout } from "@/components/app-shell/AuthLayout";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthEntry } from "@/components/forms/AuthEntry";
import { InvitationSignupForm } from "@/components/team/InvitationSignupForm";
import { getAuthContext } from "@/lib/auth/requireUser";
import { getCurrentInvitation, invitationEmailHint } from "@/lib/team/currentInvitation";

type SearchParams = Promise<{ next?: string | string[]; redirectTo?: string | string[] }>;

export default async function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  const { next, redirectTo } = await searchParams;
  if ((next ?? redirectTo) === "/join") {
    const [invite, { user }] = await Promise.all([getCurrentInvitation(), getAuthContext()]);
    if (!invite || user) redirect("/join");

    return (
      <AuthLayout highlight="Join" title="your team." description="Create your account to review your invitation.">
        <InvitationSignupForm
          key={invite.id}
          id={invite.id}
          revision={invite.revision}
          emailHint={invitationEmailHint(invite.email)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      highlight="Expert"
      title="Short-term rental reports built for agencies."
      description="Sign up to configure your agency branding, generate buyer-facing reports, and publish shareable links in minutes."
    >
      <Suspense fallback={<SignupForm pending />}><AuthEntry mode="signup" /></Suspense>
    </AuthLayout>
  );
}
