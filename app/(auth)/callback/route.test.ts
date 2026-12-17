import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const exchange = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: exchange } }),
}));

beforeEach(() => {
  exchange.mockReset().mockResolvedValue({ error: null });
});

function callback(next: string, withCode = true) {
  // The app can sit behind a proxy. Its internal URL isn't the browser's cookie host.
  const url = new URL("http://server.internal/callback");
  if (withCode) url.searchParams.set("code", "fixture");
  url.searchParams.set("next", next);
  return GET(new Request(url));
}

it("resumes the invitation on the browser's original host after verification", async () => {
  const response = await callback("/join");
  expect(exchange).toHaveBeenCalledWith("fixture");
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/join");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
});

it("preserves invitation intent when a code is missing or consumed", async () => {
  expect((await callback("/join", false)).headers.get("location")).toBe("/login?next=%2Fjoin");
  expect(exchange).not.toHaveBeenCalled();
  exchange.mockResolvedValueOnce({ error: { message: "expired" } });
  expect((await callback("/join")).headers.get("location")).toBe("/login?next=%2Fjoin");
});

it.each(["//outside.example", "/\\outside.example", "https://outside.example", "/\r\nLocation: https://outside.example"])(
  "keeps an unsafe callback destination inside the app (%s)",
  async (path) => expect((await callback(path)).headers.get("location")).toBe("/dashboard"),
);
