// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LeaseAppraisalDataStep } from "./LeaseAppraisalDataStep";
import { SalesAppraisalDataStep } from "@/components/sales-appraisal/SalesAppraisalDataStep";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import { mergeAppraisalResults, resolveAppraisalInput } from "@/lib/appraisals/resolveAppraisalInput";

vi.mock("next/image", () => ({ default: () => null }));
afterEach(cleanup);

function property() {
  const listing = createEmptyListingDraft({ country: "AU", property_address: "2/6 Tower Street", suburb: "Manly", state: "NSW", postcode: "2095", bedrooms: 1, bathrooms: 1, property_type: "apartment", updated_at: "2026-10-16T00:00:00Z" });
  const parsed = resolveAppraisalInput(listing);
  const rentalComps = [630, 650].map((weeklyRent, index) => ({ address: `${index + 1}/20 Test Street, Manly`, suburb: "Manly", propertyType: "apartment", weeklyRent, bedrooms: 1, bathrooms: 1, listingUrl: `https://example.test/rental/${index}` }));
  const domainAvm = { address: "2/6 Tower Street, Manly", urlSlug: "2-6-tower-street-manly", matchedAt: "2026-10-16T00:00:00Z", comparableSales: [], rentalEstimate: { weeklyRent: 565, confidence: "high" as const }, valuation: { lowerPrice: 760000, midPrice: 880000, upperPrice: 1000000, confidence: "high" as const } };
  listing.scraped_listing_json = mergeAppraisalResults(listing, "lease", { ...parsed, domainAvm, rentalComps,
    rentalAppraisal: { weeklyMin: 540, weeklyMidpoint: 565, weeklyMax: 590, compCount: 2, selectedCompListingIds: rentalComps.map(comp => comp.listingUrl) } });
  listing.scraped_listing_json = mergeAppraisalResults(listing, "sales", { ...resolveAppraisalInput(listing), domainAvm,
    salesAppraisal: { priceMin: 835000, priceMidpoint: 880000, priceMax: 925000, compCount: 1 } });
  return listing;
}

it("explains the automated lease guide and updates the outside-evidence warning without repricing when a selection changes", () => {
  const listing = property();
  render(<LeaseAppraisalDataStep listing={listing} onListingChange={vi.fn()} onContinue={vi.fn()} />);
  expect(screen.getByText(/weekly rental guide is based on StayPack’s starting estimate/)).toBeTruthy();
  expect(screen.getByText(/The guide is below all selected matching advertised rents/)).toBeTruthy();
  expect(screen.queryByText("These comparables drive the suggested rent range.")).toBeNull();
  const min = screen.getByLabelText("Weekly min ($)") as HTMLInputElement;
  const max = screen.getByLabelText("Weekly max ($)") as HTMLInputElement;
  fireEvent.click(screen.getByRole("tab", { name: "Comparables" }));
  const firstComp = screen.getByRole("button", { name: /1\/20 Test Street/ });
  fireEvent.click(firstComp);
  expect(min.value).toBe("540");
  expect(max.value).toBe("590");
  expect(screen.getByText(/The guide is below all selected matching advertised rents/)).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "Rent estimate" }));
  fireEvent.change(min, { target: { value: "630" } });
  fireEvent.change(max, { target: { value: "650" } });
  expect(screen.queryByText(/The guide is below all selected matching advertised rents/)).toBeNull();
  expect(screen.getByText(/The rental guide uses your entered figures/)).toBeTruthy();
});

it.each(["lease", "sales"] as const)("shows the saved %s override as the source instead of automated data", kind => {
  const listing = property();
  listing.appraisal_overrides_json = kind === "lease" ? { lease: { weeklyMin: 630, weeklyMidpoint: 640, weeklyMax: 650 } } : { sales: { priceMin: 900000, priceMidpoint: 925000, priceMax: 950000 } };
  const Component = kind === "lease" ? LeaseAppraisalDataStep : SalesAppraisalDataStep;
  render(<Component listing={listing} onListingChange={vi.fn()} onContinue={vi.fn()} />);
  expect(screen.getByText(/uses the agent’s appraisal figures/)).toBeTruthy();
  expect(screen.getByText(/Selecting comparables changes the evidence included, not your guide/)).toBeTruthy();
});

it("shows estimate age, reserving warnings for stale data and valid rent ranges", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-21T12:00:00"));
    const listing = property();
    listing.scraped_listing_json!.domainAvm!.rentalEstimate!.date = "2026-12-15";
    const renderStep = () => <LeaseAppraisalDataStep listing={listing} appraisalEndpoint="/test" onListingChange={vi.fn()} onContinue={vi.fn()} />;
    const { rerender } = render(renderStep());
    expect(screen.getByText(/6 days ago/)).toBeTruthy();
    expect(screen.queryByText(/Check against recent/)).toBeNull();
    listing.scraped_listing_json!.domainAvm!.rentalEstimate!.date = "2026-01-15";
    rerender(renderStep());
    expect(screen.getByText(/Check against recent/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Weekly min ($)"), { target: { value: "600" } });
    expect(screen.getByText(/Minimum must not exceed maximum/)).toBeTruthy();
    expect(screen.queryByText(/Check against recent|The guide is below|Guide range/)).toBeNull();
  } finally { vi.useRealTimers(); }
});

it.each(["lease", "sales"] as const)("compares the visible %s guide with independent evidence and keeps the trial private", kind => {
  const listing = property();
  const sales = kind === "sales";
  const appraisal = sales ? listing.scraped_listing_json!.salesAppraisal! : listing.scraped_listing_json!.rentalAppraisal!;
  appraisal.assessment = { assessedAt: listing.updated_at, suggestedIds: [], eligible: 8, sample: 8, thin: false,
    scattered: false, local: sales ? 1200000 : 760, trialMidpoint: 987654 };
  const Component = sales ? SalesAppraisalDataStep : LeaseAppraisalDataStep;
  render(<Component listing={listing} onListingChange={vi.fn()} onContinue={vi.fn()} />);
  expect(screen.getByText(sales ? /Recent sales of 8/ : /Asking rents for 8/)).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/Domain|AVM|987,?654/);
  fireEvent.click(screen.getByRole("button", { name: "Keep guide" }));
  expect(screen.queryByRole("button", { name: "Keep guide" })).toBeNull();
  fireEvent.change(screen.getByLabelText(sales ? "Price min ($)" : "Weekly min ($)"), {target:{value:sales?"820000":"530"}});
  expect(screen.getByText(/above your guide/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name: sales ? "Review sales" : "Review rentals"}));
  expect(screen.getByRole("tab", {name:"Comparables"}).getAttribute("aria-selected")).toBe("true");
});
