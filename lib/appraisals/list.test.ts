import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { listStrAppraisals } from "@/lib/str-appraisals/service";
import { listWorkspaceAppraisals } from "./list";

const filters = { q: "", status: "all", page: 1 };
const row = (report_id: string, kind = "sales") => ({
  report_id, kind, report: { listing: { id: "shared", hero_image_url: "/shared.jpg" } },
});

function fixture(rows: ReturnType<typeof row>[], covers: object[], legacy: object[] = []) {
  const requests: URL[] = [];
  const client = createClient("https://appraisals.test", "test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async input => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/rpc/list_appraisals")) {
        return Response.json({ rows, total: 51, counts: { draft: 51 } });
      }
      requests.push(url);
      return Response.json(url.searchParams.get("select")?.includes("media:") ? legacy : covers);
    } },
  });
  return { client, requests };
}

it("loads the two private covers for one property by report, leaving the property and STR thumbnail intact", async () => {
  const { client, requests } = fixture([row("sale"), row("rent", "lease"), row("str", "str")], [
    { report_id: "rent", cleared: "true", report: { drafts: [{ cover: "/later-upload.jpg" }] } },
    { report_id: "sale", prepared: "/default.jpg", report: { drafts: { cover: "/balcony.jpg" } } },
  ]);
  const page = await listWorkspaceAppraisals(client, "agency", filters);
  expect(page.rows.map(item => item.cover_image_url)).toEqual(["/balcony.jpg", "/later-upload.jpg", undefined]);
  expect(page.rows.every(item => item.report.listing.hero_image_url === "/shared.jpg")).toBe(true);
  expect(page).toMatchObject({ total: 51, counts: { draft: 51 } });
  expect(requests).toHaveLength(1);
  expect(requests[0].searchParams.get("agency_id")).toBe("eq.agency");
  expect(requests[0].searchParams.get("report_id")).toBe("in.(sale,rent,str)");
  expect(requests[0].searchParams.get("select")).toContain("draft_json->propertyImages->>heroImageUrl");
});

it("prefers the prepared photo, uses the input selection before preparation and honours cleared photos", async () => {
  const { client, requests } = fixture([row("ready"), row("new", "lease"), row("none")], [
    { report_id: "ready", prepared: "/ready.jpg", chosen: "/other.jpg", report: { drafts: null } },
    { report_id: "new", chosen_first: "/{width}x{height}/new.jpg", report: { drafts: [] } },
    { report_id: "none", cleared: "true", prepared: "/old.jpg", report: { drafts: null } },
  ]);
  const page = await listWorkspaceAppraisals(client, "agency", filters);
  expect(page.rows.map(item => item.cover_image_url)).toEqual(["/ready.jpg", "/1920x1080/new.jpg", null]);
  expect(requests).toHaveLength(1);
});

it("loads only missing selections from older inputs and skips plans and older campaigns", async () => {
  const { client, requests } = fixture([row("ready"), row("old", "lease"), row("broken")], [
    { report_id: "ready", prepared_first: "/first.jpg", report: { drafts: null } },
    { report_id: "old", report: { drafts: null } },
    { report_id: "broken", report: { drafts: null } },
  ], [
    { report_id: "old", media: [
      { url: "https://img.test/old.jpg", current: false, role: "photo", date: "2020-01-01" },
      { url: "https://img.test/plan.jpg", current: true, role: "floor_plan" },
      { url: "https://img.test/new.jpg", current: false, role: "photo", date: "2026-01-01" },
    ] },
    { report_id: "broken", media: "malformed" },
  ]);
  const page = await listWorkspaceAppraisals(client, "agency", filters);
  expect(page.rows.map(item => item.cover_image_url)).toEqual(["/first.jpg", "https://img.test/new.jpg", undefined]);
  expect(requests).toHaveLength(2);
  expect(requests[1].searchParams.get("report_id")).toBe("in.(old,broken)");
  expect(requests[1].searchParams.get("agency_id")).toBe("eq.agency");
});

it("uses a single batch of private covers for STR pages, keeping legacy thumbnails and intentional clears", async () => {
  const { client, requests } = fixture(["first", "second", "clear", "upload", "legacy"].map(id => row(id, "str")), [
    { report_id: "first", chosen: "/patio.jpg", report: { drafts: [] } },
    { report_id: "second", chosen: "/pool.jpg", report: { drafts: [] } },
    { report_id: "clear", cleared: "true", report: { drafts: [] } },
    { report_id: "upload", cleared: "true", report: { drafts: { cover: "/new-upload.jpg" } } },
    { report_id: "legacy", report: { drafts: null } },
  ]);
  const page = await listStrAppraisals(client, "agency", { ...filters, status: "all" });
  expect(page.rows.map(item => item.cover_image_url)).toEqual(["/patio.jpg", "/pool.jpg", null, "/new-upload.jpg", undefined]);
  expect(page.rows.every(item => item.report.listing.hero_image_url === "/shared.jpg")).toBe(true);
  expect(requests).toHaveLength(1);
  expect(requests[0].searchParams.get("report_id")).toBe("in.(first,second,clear,upload,legacy)");
});

it("hides STR covers and later uploads if the saved listing was changed to another unit", async () => {
  const address = { property_address: "5/1 Main Street", suburb: "Randwick", postcode: "2031", state: "NSW", country: "AU" };
  const listing = { id: "shared", ...address };
  const { client, requests } = fixture([row("current", "str"), row("changed", "str")], [
    { report_id: "current", reviewed_id: listing.id, ...address, property_address: "5/1 Main St",
      chosen: "/current.jpg", report: { drafts: [], listing } },
    { report_id: "changed", reviewed_id: listing.id, ...address, property_address: "6/1 Main St",
      chosen: "/stale.jpg", report: { drafts: [{ cover: "/later.jpg" }], listing } },
  ]);
  const page = await listStrAppraisals(client, "agency", { ...filters, status: "all" });
  expect(page.rows.map(item => item.cover_image_url)).toEqual(["/current.jpg", null]);
  expect(requests[0].searchParams.get("select")).toContain("listing:listings!inner(id,property_address,suburb,state,postcode,country)");
});

it("skips extra queries for empty pages", async () => {
  const { client, requests } = fixture([], []);
  expect((await listWorkspaceAppraisals(client, "agency", filters)).rows).toEqual([]);
  expect(requests).toHaveLength(0);
});
