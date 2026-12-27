import { afterEach, expect, it, vi } from "vitest";
import { requireListingAccess } from "@/lib/auth/requireUser";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import { reviewSavedAppraisalPhotos } from "@/lib/listings/savedAppraisalPhotos";
import { GET } from "./route";

vi.mock("@/lib/auth/requireUser", () => ({ requireListingAccess: vi.fn() }));
vi.mock("@/lib/listings/savedAppraisalPhotos", () => ({ reviewSavedAppraisalPhotos: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const request = (query = "appraisal=str") => GET(new Request("https://test.invalid/api/listings/saved?" + query),
  { params: Promise.resolve({ id: "saved" }) });

it.each(["appraisal=str", "appraisal=1", "view=finder"])("loads only the selected property for %s without prior reports", async query => {
  const listing = createEmptyListingDraft({ id: "saved", state: "NSW", postcode: "2500" });
  const from = vi.fn();
  vi.mocked(requireListingAccess).mockResolvedValue({ listing, agency: { country_code: "AU" }, supabase: { from } } as unknown as Awaited<ReturnType<typeof requireListingAccess>>);
  const reviewed = { ...listing, photoReviewToken: "verified" };
  vi.mocked(reviewSavedAppraisalPhotos).mockResolvedValue(reviewed);
  const result = await request(query);
  expect(requireListingAccess).toHaveBeenCalledWith("saved");
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(await result.json()).toEqual({ listing: query === "view=finder" ? listing : reviewed });
  if (query === "view=finder") expect(reviewSavedAppraisalPhotos).not.toHaveBeenCalled();
  else expect(reviewSavedAppraisalPhotos).toHaveBeenCalledWith(listing, { includeProfile: query === "appraisal=str" });
  expect(from).not.toHaveBeenCalled();
});

it.each([{ status: "archived" as const }, { country: "USA" }])("avoids paid profile calls for an ineligible saved property", async patch => {
  vi.mocked(requireListingAccess).mockResolvedValue({
    listing: createEmptyListingDraft(patch), agency: { country_code: "AU" },
  } as Awaited<ReturnType<typeof requireListingAccess>>);
  expect((await request()).ok).toBe(false);
  expect(reviewSavedAppraisalPhotos).not.toHaveBeenCalled();
});
