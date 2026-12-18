import { load } from "cheerio";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import JoinAgencyPage from "./page";

const getAuthContext = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "test" }) }) }));
vi.mock("@/lib/auth/requireUser", () => ({ getAuthContext }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/team/invitations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/team/invitations")>()),
  getInvitationByToken: async () => ({
    email: "casey@example.org",
    role: "member",
    agency: { name: "North Shore" },
    expires_at: "2099-01-01T00:00:00Z",
    accepted_at: null,
    revoked_at: null,
  }),
}));

async function renderInvitation() {
  const html = renderToStaticMarkup(await JoinAgencyPage());
  return load(html);
}

it("themes both sign-in options outside the app shell and preserves the return to /join", async () => {
  getAuthContext.mockResolvedValueOnce({ user: null });
  const $ = await renderInvitation();
  expect($("body").text()).toContain("c•••@example.org");
  expect($.html()).not.toContain("casey@example.org");
  for (const [path, label] of [
    ["login", "Sign in"],
    ["signup", "Create account"],
  ]) {
    const action = $(`a[href="/${path}?next=%2Fjoin"]`);
    expect(action.text()).toBe(label);
    expect(action.closest("[data-theme]").attr("data-theme")).toBe("staypack-workspace");
  }
});

it("keeps the final join action in the same button theme", async () => {
  getAuthContext.mockResolvedValueOnce({
    user: { email: "casey@example.org", email_confirmed_at: "2026-01-01T00:00:00Z" },
  });
  const $ = await renderInvitation();
  const join = $("button");
  expect(join.text()).toBe("Join North Shore");
  expect(join.closest("[data-theme]").attr("data-theme")).toBe("staypack-workspace");
});
