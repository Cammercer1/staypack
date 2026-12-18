import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invitesAvailable, sendTeamInvite } from "./mail";
import { suggestedProfile } from "@/lib/auth/permissions";

const send = vi.fn();
const input = {
  agency: "<North> & South\r\nAgency",
  email: "new@example.org",
  role: "member" as const,
  token: "synthetic-value",
  attempt: "single-send",
};
beforeEach(() => {
  vi.stubGlobal("fetch", send);
  vi.stubEnv("SITE_URL", "https://office.example.org");
  vi.stubEnv("TEAM_INVITE_OFFICES", "one, two");
  vi.stubEnv("RESEND_API_KEY", "fake");
  vi.stubEnv("TEAM_INVITE_FROM_EMAIL", "StayPack <hello@staypack.app>");
  vi.stubEnv("DELIVERY_FROM_EMAIL", "reports@example.org");
  vi.stubEnv("STAYPACK_BRANCH_PREVIEW", "0");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it("only enables email for configured offices outside previews", () => {
  expect(invitesAvailable("two")).toBe(true);
  expect(invitesAvailable("other")).toBe(false);
  vi.stubEnv("STAYPACK_BRANCH_PREVIEW", "1");
  expect(invitesAvailable("two")).toBe(false);
  vi.stubEnv("STAYPACK_BRANCH_PREVIEW", "0");
  vi.stubEnv("RESEND_API_KEY", "");
  expect(invitesAvailable("one")).toBe(false);
});
it("allows every office with the wildcard while keeping previews and unconfigured senders off", () => {
  vi.stubEnv("TEAM_INVITE_OFFICES", "*");
  expect(invitesAvailable("existing-office")).toBe(true);
  expect(invitesAvailable("new-office")).toBe(true);
  vi.stubEnv("STAYPACK_BRANCH_PREVIEW", "1");
  expect(invitesAvailable("existing-office")).toBe(false);
  vi.stubEnv("STAYPACK_BRANCH_PREVIEW", "0");
  vi.stubEnv("TEAM_INVITE_FROM_EMAIL", "");
  expect(invitesAvailable("new-office")).toBe(false);
  vi.stubEnv("TEAM_INVITE_FROM_EMAIL", "StayPack <hello@staypack.app>");
  vi.stubEnv("RESEND_API_KEY", "");
  expect(invitesAvailable("new-office")).toBe(false);
  expect(send).not.toHaveBeenCalled();
});
it("escapes agency input and sends a private URL once with its operation key", async () => {
  send.mockResolvedValueOnce(new Response("{}", { status: 200 }));
  expect(await sendTeamInvite(input)).toBe("accepted");
  const [url, options] = send.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails");
  expect(options.redirect).toBe("manual");
  expect(options.headers["Idempotency-Key"]).toBe(input.attempt);
  const body = JSON.parse(options.body);
  expect(body.from).toBe("StayPack <hello@staypack.app>");
  expect(body.to).toEqual([input.email]);
  expect(body.html).toContain("&lt;North&gt; &amp; South");
  expect(body.subject).not.toMatch(/[\r\n]/);
  expect(body.text).toContain("https://office.example.org/join/synthetic-value");
  expect(body.text).toContain("all office contacts and appraisals");
});
it("rejects a provider redirect without forwarding the invitation", async () => {
  send.mockResolvedValueOnce(Response.redirect("https://other.example.org", 307));
  expect(await sendTeamInvite(input)).toBe("failed");
  expect(send).toHaveBeenCalledTimes(1);
});
it("distinguishes rejection from an uncertain send without retries", async () => {
  send
    .mockResolvedValueOnce(new Response(null, { status: 422 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockRejectedValueOnce(new Error("Timeout"));
  expect(await sendTeamInvite(input)).toBe("failed");
  expect(await sendTeamInvite(input)).toBe("unknown");
  expect(await sendTeamInvite(input)).toBe("unknown");
  expect(send).toHaveBeenCalledTimes(3);
});
it("suggests only one available profile without treating email as authority", () => {
  const agent = {
    id: "a",
    name: "Taylor",
    email: " Taylor@example.org ",
    linked: false,
    invited: false,
  };
  expect(suggestedProfile([agent], "taylor@example.org")).toBe(agent);
  expect(suggestedProfile([agent, { ...agent, id: "b" }], "taylor@example.org")).toBeUndefined();
  expect(suggestedProfile([{ ...agent, linked: true }], "taylor@example.org")).toBeUndefined();
  expect(suggestedProfile([{ ...agent, invited: true }], "taylor@example.org")).toBeUndefined();
});
