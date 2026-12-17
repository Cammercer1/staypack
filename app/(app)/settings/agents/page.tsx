import { redirect } from "next/navigation";
import { invitesAvailable } from "@/lib/team/mail";
import { AgentsManager } from "@/components/settings/AgentsManager";
import { TeamNavigation } from "@/components/settings/TeamNavigation";
import { loadAgencyTeam } from "@/lib/team/loadTeam";
import { requireAgency } from "@/lib/auth/requireUser";
import { loadAgentDirectory } from "@/lib/agents/loadDirectory";

export default async function AgentsSettingsPage() {
  const { agency, role, supabase, user } = await requireAgency();
  const canManage = ["owner", "admin"].includes(role);
  const [agents, access] = await Promise.all([
    loadAgentDirectory(supabase, agency.id),
    canManage ? loadAgencyTeam(agency.id, user.id) : null,
  ]);
  if (canManage && !access) redirect("/dashboard");

  return (
    <div data-theme="staypack-workspace" className="space-y-6">
      <div>
        <h1 className="font-display text-4xl tracking-tight md:text-5xl">Team</h1>
        <p className="mt-2 text-muted-foreground">
          {canManage
            ? "Manage the agents shown on proposals."
            : "Find the agents you can add to proposals."}
        </p>
      </div>
      <TeamNavigation profiles manager={canManage} />
      <AgentsManager
        canInvite={canManage && invitesAvailable(agency.id)}
        access={access?.profiles}
        canManage={canManage}
        initialAgents={agents}
      />
    </div>
  );
}
