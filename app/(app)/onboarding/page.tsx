import { OnboardingForm } from "@/components/forms/OnboardingForm";
import { PageHeader } from "@/components/app-shell/PageHeader";

import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { getAgencyMembership, requireUser } from "@/lib/auth/requireUser";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const { user } = await requireUser();
  if (await getAgencyMembership(user.id)) redirect("/dashboard");

  if ((await searchParams).new !== "1") {
    const invitation = (await cookies()).has("sp-invitation");
    const { data, error } = await createAdminClient()
      .from("team_events")
      .select("id")
      .eq("subject_id", user.id)
      .eq("action", "remove")
      .limit(1);
    if (error) throw new Error("Unable to check office access.");
    const removed = Boolean(data?.length);
    if (removed || invitation)
      return (
        <section data-theme="staypack-workspace" className="surface-card mx-auto max-w-xl space-y-5 p-6">
          <h1 className="font-display text-3xl">
            {removed ? "Your office access has ended" : "You have an invitation"}
          </h1>
          <p>
            {removed
              ? "Your account still works. Ask your manager for a new invitation to rejoin the office."
              : "Review the invitation to join your team and use its existing settings."}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            {invitation && (
              <Link href="/join" className="du-btn du-btn-primary">
                Review invitation
              </Link>
            )}
            <Link className="du-link" href="/onboarding?new=1">
              Create a separate office
            </Link>
            <LogoutButton />
          </div>
        </section>
      );
  }
  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <PageHeader
        eyebrow="Onboarding"
        highlight="Set up"
        title="your agency profile."
        description="Add your branding and defaults once. Every STR potential report you create will inherit this look and feel."
      />
      <p>Joining an existing team? Open the link in your invitation email.</p>
      <OnboardingForm />
    </div>
  );
}
