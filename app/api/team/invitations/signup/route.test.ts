import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  cookie: vi.fn(),
  lookup: vi.fn(),
  auth: vi.fn(),
  signUp: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: mocks.cookie }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/auth/requireUser", () => ({ getAuthContext: mocks.auth }));
vi.mock("@/lib/team/invitations", async (original) => ({
  ...(await original<typeof import("@/lib/team/invitations")>()),
  getInvitationByToken: mocks.lookup,
}));

const origin = "https://office.example.org";
const input = { id: "312f7280-518f-49e2-8ce6-b2bf98677bb2", revision: 2, password: "test-password" };
const invitation = {
  id: input.id, revision: input.revision, email: "casey+agency@example.org",
  expires_at: "2099-01-01T00:00:00Z", accepted_at: null, revoked_at: null,
};
const submit = (body: unknown = input, source = origin) =>
  POST(new Request(origin + "/api/team/invitations/signup", {
    method: "POST",
    headers: { origin: source, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SITE_URL", origin);
  mocks.cookie.mockReturnValue({ value: "a".repeat(43) });
  mocks.lookup.mockResolvedValue(invitation);
  mocks.auth.mockResolvedValue({ user: null, supabase: { auth: { signUp: mocks.signUp } } });
  mocks.signUp.mockResolvedValue({ data: { user: { email: invitation.email }, session: null }, error: null });
});
afterEach(() => vi.unstubAllEnvs());

it("signs up the exact invited address without returning private data or accepting the invitation", async () => {
  const response = await submit();
  expect(mocks.cookie).toHaveBeenCalledWith("sp-invitation");
  expect(mocks.lookup).toHaveBeenCalledWith({}, "a".repeat(43));
  expect(mocks.signUp).toHaveBeenCalledWith({
    email: invitation.email,
    password: input.password,
    options: { emailRedirectTo: origin + "/callback?next=%2Fjoin" },
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ signedIn: false });
});

it.each([
  null,
  { ...invitation, expires_at: "2000-01-01" },
  { ...invitation, accepted_at: "2026-01-01" },
  { ...invitation, revoked_at: "2026-01-01" },
  { ...invitation, revision: 3 },
  { ...invitation, id: "6dd011bc-b4a6-4d70-b15a-299548607b31" },
])("rejects a stale, replaced or unavailable invitation (%#)", async (record) => {
  mocks.lookup.mockResolvedValueOnce(record);
  expect((await submit()).status).toBe(409);
  expect(mocks.signUp).not.toHaveBeenCalled();
});

it("requires the handoff cookie and a signed-out visitor", async () => {
  mocks.cookie.mockReturnValueOnce(undefined);
  expect((await submit()).status).toBe(409);
  expect(mocks.lookup).not.toHaveBeenCalled();
  mocks.auth.mockResolvedValueOnce({ user: { id: "existing" } });
  expect((await submit()).status).toBe(409);
  expect(mocks.signUp).not.toHaveBeenCalled();
});

it("rejects alternate recipients, invalid passwords and cross-origin submissions before lookup", async () => {
  expect((await submit({ ...input, email: "other@example.org" })).status).toBe(403);
  expect((await submit({ ...input, password: "x" })).status).toBe(403);
  expect((await submit(input, "https://other.example.org")).status).toBe(403);
  expect(mocks.lookup).not.toHaveBeenCalled();
  expect(mocks.signUp).not.toHaveBeenCalled();
});

it("does not expose provider messages containing an address", async () => {
  mocks.signUp.mockResolvedValueOnce({ error: { status: 429, message: invitation.email } });
  const response = await submit();
  expect(response.status).toBe(429);
  expect(await response.text()).not.toContain(invitation.email);
});
