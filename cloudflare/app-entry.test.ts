import { expect, it, vi } from "vitest";
import worker from "./app-entry";

vi.mock("vinext/server/fetch-handler", () => ({
  default: { fetch: async () => new Response("private app", { headers: { "Cache-Control": "public" } }) },
}));
vi.mock("./appraisalConsumer", () => ({ consumeAppraisalJobs: vi.fn() }));
vi.mock("./scheduled", () => ({ scheduledMaintenance: vi.fn() }));

const context = { waitUntil: vi.fn() };
const env = { PUBLIC_REPORTS: { fetch: async () => new Response("public report") } };
const get = (path: string) => worker.fetch(new Request(`https://staypack.app${path}`), env, context);

it.each(["/join", "/join/synthetic", "/signup?next=%2Fjoin", "/signup.rsc?next=%2Fjoin", "/settings/team?profile=test", "/settings/agents", "/api/team", "/api/team/access"])(
  "keeps private team responses out of caches and referrers at %s", async path => {
    const response = await get(path);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  },
);

it("keeps the private print path in the app and public reports with the report Worker", async () => {
  expect(await (await get("/proposal/print/synthetic")).text()).toBe("private app");
  expect(await (await get("/proposal/synthetic")).text()).toBe("public report");
});
