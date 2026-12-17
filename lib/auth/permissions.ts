import type { AgencyRole } from "@/lib/types";

export function managesOffice(role?: AgencyRole) {
  return role === "owner" || role === "admin";
}

export function canManageRole(actor: AgencyRole, target: AgencyRole) {
  return actor === "owner" || (actor === "admin" && target === "member");
}

export const roles = {
  member:
    "Can see and edit all office contacts and appraisals. Can publish, update or stop sharing any proposal.",
  admin: "Can also invite and remove Members, archive work and edit agent profiles and office settings.",
  owner: "Can also manage Admins, appoint another Owner and manage billing when enabled.",
};
export const roleName = { owner: "Owner", admin: "Admin", member: "Member" };

export type TeamPerson = {
  id: string;
  email: string | null;
  name: string | null;
  role: AgencyRole;
  status: "active" | "pending" | "expired";
  self: boolean;
  revision: number;
  agent_profile_id: string | null;
  expires_at: string | null;
  delivery: "sending" | "accepted" | "failed" | "unknown" | null;
};
export type TeamProfile = {
  id: string;
  name: string;
  email: string | null;
  linked: boolean;
  invited: boolean;
};
export type TeamRoster = { rows: TeamPerson[]; profiles: TeamProfile[]; total: number };

export function suggestedProfile(profiles: TeamProfile[], email: string) {
  const match = profiles.filter(
    (p) => !p.linked && !p.invited && p.email?.trim().toLowerCase() === email.trim().toLowerCase(),
  );
  return email.trim() && match.length === 1 ? match[0] : undefined;
}
