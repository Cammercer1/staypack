import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { GET } from "./route";

const requireAgency = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/requireUser", () => ({ requireAgency }));

it("applies address matching within the agency's active country library before the result limit", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json([]));
  const supabase = createClient("http://localhost:54321", "test", { global: { fetch: fetcher } });
  requireAgency.mockResolvedValue({ supabase, agency: { id: "ashcott-test", country_code: "AU" } });
  const response = await GET(new Request("http://localhost/api/properties?q=Unit%2016%2C%208%E2%80%9312%20Ashcott%20St."));
  expect(response.status).toBe(200);
  const filters = new URL(fetcher.mock.calls[0][0]).searchParams;
  expect(Object.fromEntries(filters)).toMatchObject({ agency_id: "eq.ashcott-test", country: "eq.Australia", status: "neq.archived", limit: "20" });
  const filter = filters.get("property_address")!;
  expect(filter.startsWith("imatch.")).toBe(true);
  const address = new RegExp(filter.slice("imatch.".length), "i");
  expect(address.test("16/8-12 Ashcott Street")).toBe(true);
  expect(address.test("116/8-12 Ashcott Street")).toBe(false);
});

it("finds a pasted address across separately stored fields beyond the first page", async () => {
  const property = { property_address: "78 Sample Street", suburb: "Manly", state: "NSW", postcode: "2095" };
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, () => ({ ...property, suburb: "Other" }))))
    .mockResolvedValueOnce(Response.json([property]));
  const supabase = createClient("http://localhost:54321", "test", { global: { fetch: fetcher } });
  requireAgency.mockResolvedValue({ supabase, agency: { id: "agency", country_code: "AU" } });
  const response = await GET(new Request("http://localhost/api/properties?q=78%20Sample%20St,%20Manly,%20NSW%202095"));
  expect(await response.json()).toEqual({ properties: [property] });
  const filters = new URL(fetcher.mock.calls[1][0]).searchParams;
  expect(Object.fromEntries(filters)).toMatchObject({ agency_id: "eq.agency", country: "eq.Australia", offset: "100" });
  expect(new RegExp(filters.get("property_address")!.slice(7), "i").test(property.property_address)).toBe(true);
});
