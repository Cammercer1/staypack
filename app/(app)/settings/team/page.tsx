import { redirect } from "next/navigation";
import { TeamManager } from "@/components/settings/TeamManager";
import { requireAgency } from "@/lib/auth/requireUser";
import { managesOffice } from "@/lib/auth/permissions";
import { loadAgencyTeam } from "@/lib/team/loadTeam";
import { invitesAvailable } from "@/lib/team/mail";

export default async function TeamSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ profile?: string }>;
}) {
  const { agency, user, role, linkedAgentId } = await requireAgency();
  const manager = managesOffice(role);
  const roster = manager ? await loadAgencyTeam(agency.id, user.id) : undefined;
  if (manager && !roster) redirect("/dashboard");
  return (
    <TeamManager
      key={user.id}
      role={role}
      agency={agency.name}
      email={user.email ?? ""}
      initial={roster}
      inviteProfile={manager ? (await searchParams).profile : undefined}
      linked={Boolean(linkedAgentId)}
      canInvite={manager && invitesAvailable(agency.id)}
    />
  );
}
