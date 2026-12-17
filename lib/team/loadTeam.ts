import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TeamRoster } from "@/lib/auth/permissions";

export async function loadAgencyTeam(
  agencyId: string,
  userId: string,
  query?: { search: string; state: string; offset: number },
): Promise<TeamRoster | undefined> {
  const { data, error } = await createAdminClient().rpc("team_roster", {
    p_actor: userId,
    p_agency: agencyId,
    p_search: query?.search ?? "",
    p_state: query?.state ?? "all",
    p_offset: query?.offset ?? 0,
  });
  // The manager may have lost access between the session check and the roster read.
  if (error?.code === "42501") return undefined;
  if (error) throw new Error("Unable to load the team. Refresh and try again.");
  return data as TeamRoster;
}
