import { beforeEach, expect, it, vi } from "vitest";
import SignupPage from "./page";
import { InvitationSignupForm } from "@/components/team/InvitationSignupForm";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), invite: vi.fn() }));
vi.mock("@/lib/auth/requireUser", () => ({ getAuthContext: mocks.auth }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "test" }) }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/team/invitations", async (original) => ({
  ...(await original<typeof import("@/lib/team/invitations")>()),
  getInvitationByToken: mocks.invite,
}));

const page = (next: string) => SignupPage({ searchParams: Promise.resolve({ next }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: null });
  mocks.invite.mockResolvedValue({
    id: "invitation", revision: 4, email: "casey+team@example.org", expires_at: "2099-01-01",
  });
});

it("passes only a masked hint and the invitation reference to the signup form", async () => {
  const form = (await page("/join")).props.children;
  expect(form.type).toBe(InvitationSignupForm);
  expect(form.props).toEqual({ id: "invitation", revision: 4, emailHint: "c•••@example.org" });
});

it("leaves ordinary signup independent of the invitation cookie", async () => {
  await page("/dashboard");
  expect(mocks.invite).not.toHaveBeenCalled();
  expect(mocks.auth).not.toHaveBeenCalled();
});

it("returns to the invitation for missing links and signed-in users", async () => {
  mocks.invite.mockResolvedValueOnce(null);
  await expect(page("/join")).rejects.toMatchObject({ digest: expect.stringContaining(";/join;") });
  mocks.auth.mockResolvedValueOnce({ user: { id: "another-account" } });
  await expect(page("/join")).rejects.toMatchObject({ digest: expect.stringContaining(";/join;") });
});
