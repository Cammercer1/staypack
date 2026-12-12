import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/requireUser", () => ({ requireAgency: auth }));
const event = {
  action: "download",
  source: "editor",
  screen: "compact",
  format: "square",
  anotherProperty: true,
};
function send(body: unknown, origin = "https://test.invalid") {
  return POST(
    new Request("https://test.invalid/api/social/activity", {
      method: "POST",
      headers: { origin },
      body: JSON.stringify(body),
    }),
  );
}
afterEach(() => {
  vi.restoreAllMocks();
  auth.mockReset();
});
it("records only validated event fields after an agency check", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  auth.mockResolvedValue({ agency: { id: "private-id" } });
  const result = await send(event);
  expect(result.status).toBe(200);
  expect(result.headers.get("Cache-Control")).toContain("no-store");
  expect(auth).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledWith("social_activity", event);
});
it("rejects cross-site, unknown, unauthenticated and identifiable events", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  expect((await send(event, "https://other.invalid")).status).toBe(403);
  for (const input of [
    { caption: "text" },
    { listing_id: "id" },
    { address: "private" },
    { action: "publish" },
    { format: "other" },
  ]) {
    expect((await send({ ...event, ...input })).status).toBe(400);
  }
  auth.mockRejectedValueOnce(new Error("Sign in first"));
  expect((await send(event)).ok).toBe(false);
  expect(log).not.toHaveBeenCalled();
});
