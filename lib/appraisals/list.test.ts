import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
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
  expect(requests[0].searchParams.get("report_id")).toBe("in.(sale,rent)");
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

it("skips extra queries for empty and STR-only pages", async () => {
  for (const rows of [[], [row("str", "str")]]) {
    const { client, requests } = fixture(rows, []);
    expect((await listWorkspaceAppraisals(client, "agency", filters)).rows).toEqual(rows);
    expect(requests).toHaveLength(0);
  }
});
