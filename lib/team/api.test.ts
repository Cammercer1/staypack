import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as open } from "@/app/join/[token]/route";
import { POST as join } from "@/app/api/team/invitations/accept/route";
import { teamRequest } from "./api";
import { hashInviteToken } from "./invitations";

const mock = vi.hoisted(() => ({
  user: vi.fn(),
  member: vi.fn(),
  rpc: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  receipt: vi.fn(),
  cookie: vi.fn(),
  send: vi.fn(),
  enabled: vi.fn(),
  verify: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("@/lib/auth/requireUser", () => ({
  getAuthContext: mock.user,
  getAgencyMembership: mock.member,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mock.rpc, from: () => ({ update: mock.update }) }),
}));
vi.mock("./mail", () => ({ invitesAvailable: mock.enabled, sendTeamInvite: mock.send }));
vi.mock("next/headers", () => ({ cookies: () => ({ get: mock.cookie }) }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { signInWithPassword: mock.verify, signOut: mock.logout } }),
}));

const id = "312f7280-518f-49e2-8ce6-b2bf98677bb2";
const membershipId = "6dd011bc-b4a6-4d70-b15a-299548607b31";
const actor = { id: "account", email: "owner@example.org", email_confirmed_at: "2026-01-01" };
const member = {
  membershipId,
  role: "owner",
  membershipRevision: 2,
  agency: { id: "agency", name: "Office" },
};
const target = { id, revision: 1 };
const invite = { email: " New@EXAMPLE.ORG ", operationId: id };
const origin = "https://office.example.org";
const request = (body: unknown, source = origin) =>
  new Request(origin + "/api/team", {
    method: "POST",
    headers: { origin: source, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.resetAllMocks();
  mock.user.mockResolvedValue({ user: actor });
  mock.member.mockResolvedValue(member);
  mock.enabled.mockReturnValue(true);
  mock.rpc.mockResolvedValue({ data: { id, email: "new@example.org", role: "member" } });
  mock.send.mockResolvedValue("accepted");
  const chain = { eq: mock.eq, select: () => ({ maybeSingle: mock.receipt }) };
  mock.eq.mockReturnValue(chain);
  mock.update.mockReturnValue(chain);
  mock.receipt.mockResolvedValue({ data: { id } });
  mock.cookie.mockReturnValue({ value: "a".repeat(43) });
});
afterEach(() => vi.unstubAllEnvs());

it("only the explicit confirmed email flow can consume a link", async () => {
  const token = "a".repeat(43);
  const response = await open(new Request(origin + "/join/" + token), {
    params: Promise.resolve({ token }),
  });
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/join");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.cookies.get("sp-invitation")).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  });
  expect(mock.rpc).not.toHaveBeenCalled();
  expect((await join(request({ ...target, role: "admin" }))).status).toBe(403);
  mock.user.mockResolvedValueOnce({ user: { ...actor, email_confirmed_at: null } });
  expect((await join(request(target))).status).toBe(403);
  mock.cookie.mockReturnValueOnce(undefined);
  expect((await join(request(target))).status).toBe(410);
  expect(mock.rpc).not.toHaveBeenCalled();
  const success = await join(request(target));
  expect(success.status).toBe(200);
  expect(mock.rpc).toHaveBeenCalledWith("join_team", {
    p_actor: "account",
    p_hash: hashInviteToken(token),
    p_invitation: id,
    p_revision: 1,
  });
  expect(success.cookies.get("sp-invitation")?.value).toBe("");
});
it("derives authority on the server and never gives the inviter the link", async () => {
  const response = await teamRequest(request(invite), "invite");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ success: true, delivery: "accepted" });
  const { token, attempt } = mock.send.mock.calls[0][0];
  expect(token).toMatch(/^[a-zA-Z0-9_-]{43}$/);
  expect(mock.rpc).toHaveBeenCalledWith("manage_team", {
    p_actor: "account",
    p_agency: "agency",
    p_action: "invite",
    p_data: {
      email: "new@example.org",
      role: "member",
      profileId: null,
      operationId: id,
      actorMembership: membershipId,
      actorRevision: 2,
      hash: hashInviteToken(token),
      attempt,
    },
  });
  expect(mock.eq).toHaveBeenCalledWith("send_attempt", attempt);
  expect(JSON.stringify(mock.rpc.mock.calls)).not.toContain(token);
});
it("rejects cross-origin requests, unknown fields, forged privileges and oversized payloads", async () => {
  expect((await teamRequest(request(invite, "https://unknown.example.org"), "invite")).status).toBe(403);
  expect(mock.user).not.toHaveBeenCalled();
  for (const fields of [
    { role: "owner" },
    { email: "invalid" },
    { p_actor: "another" },
    { profileId: "invalid" },
    { email: "a".repeat(4200) },
  ]) {
    expect((await teamRequest(request({ ...invite, ...fields }), "invite")).status).toBe(400);
  }
  mock.user.mockResolvedValueOnce({ user: null });
  expect((await teamRequest(request(invite), "invite")).status).toBe(401);
  mock.enabled.mockReturnValue(false);
  expect((await teamRequest(request(invite), "invite")).status).toBe(503);
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(mock.send).not.toHaveBeenCalled();
});
it("reports revoked access during a roster read separately from a database outage", async () => {
  mock.rpc.mockResolvedValueOnce({ error: { code: "42501" } });
  expect((await teamRequest(request({}), "list")).status).toBe(403);
  mock.rpc.mockResolvedValueOnce({ error: { code: "08006" } });
  expect((await teamRequest(request({}), "list")).status).toBe(503);
});
it("blocks Member roster enumeration and Admin escalation", async () => {
  mock.member.mockResolvedValue({ ...member, role: "member" });
  for (const action of [
    "list",
    "invite",
    "remove",
    "role",
    "resend",
    "link",
    "ownership",
    "cancel",
  ] as const) {
    expect((await teamRequest(request(invite), action)).status).toBe(403);
  }
  mock.member.mockResolvedValue({ ...member, role: "admin" });
  expect((await teamRequest(request({ ...invite, role: "admin" }), "invite")).status).toBe(403);
  expect((await teamRequest(request({ ...target, role: "member" }), "role")).status).toBe(403);
  expect(
    (await teamRequest(request({ ...target, role: "owner", password: "test" }), "ownership")).status,
  ).toBe(403);
  expect((await teamRequest(request({ ...target, id: membershipId }), "remove")).status).toBe(403);
  expect(mock.rpc).not.toHaveBeenCalled();
  expect(mock.verify).not.toHaveBeenCalled();
});
it("requires fresh password verification for this Owner and does not forward credentials to Postgres", async () => {
  const change = { ...target, role: "owner", password: "fixture-only" };
  mock.verify
    .mockResolvedValueOnce({ error: true })
    .mockResolvedValueOnce({ data: { user: { id: "other" } } })
    .mockResolvedValueOnce({ data: { user: actor } });
  expect((await teamRequest(request(change), "ownership")).status).toBe(403);
  expect((await teamRequest(request(change), "ownership")).status).toBe(403);
  expect(mock.rpc).not.toHaveBeenCalled();
  expect((await teamRequest(request(change), "ownership")).status).toBe(200);
  expect(mock.logout).toHaveBeenCalledWith({ scope: "local" });
  expect(mock.rpc.mock.calls[0][1].p_data).toMatchObject({ ...target, role: "owner", verified: true });
  expect(mock.rpc.mock.calls[0][1].p_data).not.toHaveProperty("password");
});
it("handles duplicate requests, uncertain sends and superseded receipts", async () => {
  mock.rpc.mockResolvedValueOnce({ data: { duplicate: true } });
  expect(await (await teamRequest(request(invite), "invite")).json()).toEqual({
    success: true,
    duplicate: true,
  });
  expect(mock.send).not.toHaveBeenCalled();
  mock.send.mockResolvedValueOnce("failed");
  const failed = await teamRequest(request({ ...target, operationId: id }), "resend");
  expect(await failed.json()).toEqual({ success: true, delivery: "failed" });
  mock.receipt.mockResolvedValueOnce({ data: null });
  const stale = await teamRequest(request(invite), "invite");
  expect(await stale.json()).toEqual({ success: true, delivery: "unknown" });
});
it.each([
  ["PT410", 410],
  ["PT409", 409],
  ["PT429", 429],
  ["PT404", 404],
  ["42501", 403],
  ["23505", 409],
  ["unexpected", 503],
] as const)("maps database failure %s without sending", async (code, status) => {
  mock.rpc.mockResolvedValueOnce({ error: { code, message: "provider diagnostics" } });
  const response = await teamRequest(request(invite), "invite");
  expect(response.status).toBe(status);
  if (!code.startsWith("PT")) expect(await response.text()).not.toContain("diagnostics");
  expect(mock.send).not.toHaveBeenCalled();
});
