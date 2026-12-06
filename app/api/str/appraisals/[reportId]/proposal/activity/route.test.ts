import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { createProposalFixture } from "@/lib/digital-proposals/fixtures";

const mocks = vi.hoisted(() => ({ access: vi.fn(), rpc: vi.fn(), adminRpc: vi.fn(), select: vi.fn(), eq: vi.fn(), in: vi.fn() }));
vi.mock("@/lib/digital-proposals/server", async () => ({ ...await import("@/lib/digital-proposals/errors"), requireProposalAppraisalAccess: mocks.access }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.adminRpc }) }));
const params = Promise.resolve({ reportId: "report-a" });
const get = (query: string) => GET(new Request(`https://staypack.app/api/str/appraisals/report-a/proposal/activity?${query}`), { params });
beforeEach(() => {
  vi.clearAllMocks();
  const query = { select: mocks.select, eq: mocks.eq, in: mocks.in };
  mocks.select.mockReturnValue(query);
  mocks.eq.mockReturnValue(query);
  mocks.access.mockResolvedValue({ agency: { id: "agency-a" }, report: { id: "report-a" }, supabase: { rpc: mocks.rpc, from: () => query } });
});
it("resolves the same page ID to the title on its displayed version and bounds the period across pages", async () => {
  const at = "2026-10-11T01:00:00.000Z";
  const events = ["a", "b"].map(id => ({ id, versionId: id, kind: "page", target: "appraisal", at }));
  mocks.rpc.mockResolvedValue({ data: { latest: events[1], versions: [], targets: [], visits: [{ events }] } });
  const data = createProposalFixture();
  mocks.in.mockResolvedValue({ data: [
    { id: "a", data, pages: [{ id: "appraisal", title: "Original appraisal" }] },
    { id: "b", data, pages: [{ id: "appraisal", title: "Estimate for {{property.suburb}}" }] },
  ] });
  const response = await get(`view=visits&period=7&page=2&through=${at}`);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(mocks.rpc).toHaveBeenCalledWith("proposal_visit_activity", expect.objectContaining({
    p_agency_id: "agency-a", p_report_id: "report-a", p_through: at, p_since: "2026-10-04T01:00:00.000Z", p_offset: 5,
  }));
  const result = await response.json();
  expect(result.visits[0].events.map((event: { label: string }) => event.label)).toEqual(["Original appraisal", `Estimate for ${data.property.suburb}`]);
  expect(mocks.eq.mock.calls).toEqual([["agency_id", "agency-a"], ["report_id", "report-a"]]);
  expect(mocks.adminRpc).not.toHaveBeenCalled();
});
it("rejects incomplete drill-downs and invalid version IDs before reading events", async () => {
  for (const query of ["kind=page", "version=no", "period=365", "page=-1"]) expect((await get("view=visits&" + query)).status).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("retains the original summary response for existing clients", async () => {
  const summary = { opens: 0, sessions: 0, lastOpened: null, items: [] };
  mocks.adminRpc.mockResolvedValue({ data: summary });
  expect(await (await get("")).json()).toEqual(summary);
});
