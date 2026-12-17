import type { TeamPerson, TeamRoster } from "@/lib/auth/permissions";
import type { AgencyRole } from "@/lib/types";

export function previewRoster(role: AgencyRole, solo = false): TeamRoster {
  const person = (
    id: string,
    name: string | null,
    role: AgencyRole,
    status: TeamPerson["status"] = "active",
  ): TeamPerson => ({
    id,
    name,
    role,
    email: `${id}@example.org`,
    revision: 1,
    status,
    self: false,
    agent_profile_id: null,
    delivery: null,
    expires_at:
      status === "active"
        ? null
        : status === "pending"
          ? "2030-04-01T00:00:00Z"
          : "2024-04-01T00:00:00Z",
  });
  const rows = [
    person("alex", "Alex Rivera", "owner"),
    person("taylor", "Taylor Park", "admin"),
    person("sam", "Sam Chen", "member"),
    person("riley", null, "member", "pending"),
    person("george", null, "admin", "expired"),
  ];
  rows.find((p) => p.role === role)!.self = true;
  rows[2].agent_profile_id = "sam";
  if (solo) rows.splice(1);
  return {
    rows,
    total: rows.length,
    profiles: [
      { id: "sam", name: "Sam Chen", email: "sam@example.org", linked: true, invited: false },
      { id: "morgan", name: "Morgan Reed", email: "morgan@example.org", linked: false, invited: false },
    ],
  };
}

export function teamPreview(screen?: string) {
  const role = screen === "team-admin" ? "admin" : screen === "team-member" ? "member" : "owner";
  const roster = previewRoster(role, screen === "team-solo");
  return (url: URL, method: string, body: Partial<TeamPerson> & { profileId?: string }) => {
    if (role === "member") return Response.json({}, { status: 403 });
    if (method === "GET") {
      const state = url.searchParams.get("state") || "all";
      const search = url.searchParams.get("search")?.toLowerCase() ?? "";
      const rows = roster.rows.filter(
        (p) =>
          (state === "all" || p.status === state) &&
          `${p.email} ${p.name ?? ""}`.toLowerCase().includes(search),
      );
      return Response.json({ ...roster, rows, total: rows.length });
    }
    const row = roster.rows.find((p) => p.id === body.id);
    if (method === "DELETE") roster.rows = roster.rows.filter((p) => p.id !== body.id);
    else if (url.pathname === "/api/team/invitations" && body.email && body.role) {
      if (roster.rows.some((p) => p.email === body.email))
        return Response.json({ error: "This person already has access." }, { status: 409 });
      roster.rows.unshift({
        id: crypto.randomUUID(),
        name: null,
        email: body.email,
        revision: 1,
        role: body.role,
        status: "pending",
        agent_profile_id: body.profileId ?? null,
        self: false,
        delivery: "accepted",
        expires_at: "2030-05-01T00:00:00Z",
      });
    } else if (row) {
      row.revision++;
      if (body.role) row.role = body.role;
      if ("profileId" in body) row.agent_profile_id = body.profileId ?? null;
      if (url.pathname.endsWith("/resend")) row.status = "pending";
    }
    for (const profile of roster.profiles) {
      profile.invited = roster.rows.some(
        (p) => p.status === "pending" && p.agent_profile_id === profile.id,
      );
      profile.linked = roster.rows.some(
        (p) => p.status === "active" && p.agent_profile_id === profile.id,
      );
    }
    return Response.json({ success: true });
  };
}
