// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { assignmentBrand, assignmentSchema } from "@/lib/digital-proposals/assignment";
import havenlySales from "@/lib/digital-proposals/assignments/havenly-sales.json";
import { proposalFromAppraisalReport } from "@/lib/digital-proposals/data";
import { havenlySalesExample } from "@/lib/sales-appraisal/havenlySalesExample";
import { formatCurrency } from "@/lib/reports/formatters";
import { HavenlyNextSteps } from "./HavenlyNextSteps";
import { SalesEstimate } from "./SalesEstimate";
import { SalesEvidence } from "./SalesEvidence";
import { SalesCampaign } from "./SalesCampaign";
import { SellingCosts } from "./SellingCosts";

const assignment = assignmentSchema.parse(havenlySales);
const brand = assignmentBrand(assignment);
afterEach(cleanup);

function fixture() {
  const data = proposalFromAppraisalReport(havenlySalesExample(true), "sales", "Jordan Taylor", "havenly-sales");
  if (data.appraisal?.kind !== "sales") throw new Error("Expected a sales appraisal");
  return { data, appraisal: data.appraisal, motion: false };
}

it("lets a vendor inspect each sold price without changing the appraisal or disclosing a hidden evidence page", () => {
  const props = fixture();
  const original = structuredClone(props.data);
  const { rerender } = render(<SalesEstimate {...props} brand={brand} title="Estimate" showEvidence />);
  const chart = screen.getByRole("region", { name: "Selected sales and your estimate" });
  expect(chart.textContent).toContain("4 selected sales");
  expect(chart.textContent).toContain("903/22 River Walk");
  expect(chart.textContent).not.toContain("Offers over");
  fireEvent.click(within(chart).getByRole("button", { name: "Next sale" }));
  expect(chart.textContent).toContain("$1,365,000");
  fireEvent.click(within(chart).getByRole("button", { name: "Next sale" }));
  expect(chart.textContent).toContain("$140,000 below your estimated range");
  fireEvent.click(within(chart).getByRole("button", { name: /807\/45 Ocean Parade/ }));
  expect(chart.textContent).toContain("Sold 29 May 2026");
  expect(props.data).toEqual(original);
  rerender(<SalesEstimate {...props} brand={brand} title="Estimate" showEvidence={false} />);
  expect(screen.queryByRole("button", { name: "Next sale" })).toBeNull();
  expect(screen.queryByText(/River Walk/)).toBeNull();
});

it("cycles through homes that share a price marker without excluding a result", () => {
  const props = fixture();
  props.appraisal.comparables[0].price = props.appraisal.comparables[1].price;
  render(<SalesEstimate {...props} brand={brand} title="Estimate" showEvidence />);
  const chart = screen.getByRole("region", { name: "Selected sales and your estimate" });
  const marker = within(chart).getByRole("button", { name: /2 sales at/ });
  fireEvent.click(marker);
  expect(chart.textContent).toContain("504/11 River Walk");
  fireEvent.click(marker);
  expect(chart.textContent).toContain("807/45 Ocean Parade");
});

it("keeps the assessment and property appeal points accessible with or without a gallery", async () => {
  const props = fixture();
  props.data.property.gallery = [];
  props.data.property.heroImageUrl = "";
  render(<SalesEstimate {...props} brand={brand} title="Estimate" showEvidence />);
  expect(screen.queryByRole("region", { name: "Property photos" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Our assessment" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain(props.appraisal.highlights[0]);
  expect(dialog.textContent).toContain(props.appraisal.methodology);
});

it("keeps listings separate, preserves qualifiers and tracks the original selection index", () => {
  const props = fixture();
  const items = props.appraisal.comparables;
  const listing = items.splice(4, 1)[0];
  listing.price = 1_400_000;
  items.splice(1, 0, listing);
  const { container, rerender } = render(<SalesEvidence brand={brand} {...props} showRange />);
  const selectedIndex = () => container.querySelector("[data-proposal-comparable]")?.getAttribute("data-proposal-comparable");
  expect(selectedIndex()).toBe("0");
  expect(screen.getByText(/3 of the 4 disclosed sale prices/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "How these properties compare" }));
  expect(screen.getByRole("dialog").textContent).toContain(props.appraisal.evidenceNote);
  expect(screen.getByRole("dialog").textContent).toContain(props.appraisal.evidenceDisclaimer);
  fireEvent.click(screen.getByRole("button", { name: "Close comparison" }));
  expect(screen.getByText("95 m² floor")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
  expect(selectedIndex()).toBe("2");
  expect(screen.getByText(/Within your estimated range/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "For sale (2)" }));
  expect(selectedIndex()).toBe("1");
  expect(container.textContent).toContain("Offers over $1,400,000");
  expect(container.textContent).not.toMatch(/estimated range|Sold 29/);
  fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
  expect(selectedIndex()).toBe("5");
  fireEvent.click(screen.getByRole("button", { name: "Sold (4)" }));
  rerender(<SalesEvidence brand={brand} {...props} showRange={false} />);
  expect(container.textContent).not.toMatch(/estimated range/);
  expect(selectedIndex()).toBe("0");
});

it("never creates a result or a cost estimate when the relevant figures are missing", () => {
  const props = fixture();
  Object.assign(props.appraisal, { minimum: null, maximum: null, midpoint: null, comparables: [], evidenceNote: "" });
  render(<><SalesEstimate {...props} title="Price" brand={brand} showEvidence /><SalesEvidence brand={brand} {...props} showRange /></>);
  expect(screen.getByText(/No comparable properties/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Explore selling costs" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Next sale" })).toBeNull();
});

it("subtracts only the vendor’s inputs, rejects invalid amounts and clears all fields", () => {
  const { appraisal } = fixture();
  const original = structuredClone(appraisal);
  render(<SellingCosts appraisal={appraisal} money={formatCurrency} />);
  const input = (name: RegExp, value: string) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
  expect(screen.getByText(/Enter a cost/)).toBeTruthy();
  input(/Marketing/, "2,000");
  expect(screen.getByText("Less estimated costs of $2,000")).toBeTruthy();
  input(/commission/, "2.5");
  input(/Legal/, "1000");
  expect(screen.getByText("$1,186,500 – $1,342,500")).toBeTruthy();
  input(/Legal/, "1,2");
  expect(screen.getByRole("alert")).toBeTruthy();
  input(/Legal/, "1,500,000");
  expect(screen.getByRole("alert").textContent).toContain("exceed");
  input(/commission/, "101");
  expect(screen.getByRole("alert").textContent).toContain("100%");
  fireEvent.click(screen.getByRole("button", { name: "Clear figures" }));
  expect(screen.getByText(/Enter a cost/)).toBeTruthy();
  expect(appraisal).toEqual(original);
});

it("shows different vendor decisions for each method and keeps the agent contact available", () => {
  const { data } = fixture();
  data.agents = [{ name: "Agent", phone: "", role: "Sales", email: "sales@example.com", photoUrl: "" }];
  const page = assignment.defaults.pages.find(item => item.id === "campaign")!;
  render(<><SalesCampaign data={data} page={page} methods={page.sellingMethods!} motion={false} />
    <HavenlyNextSteps data={data} title="Next steps" body="Talk to us" /></>);
  expect(screen.getByText(/counter it or wait/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Auction" }));
  expect(screen.getByText(/confidential reserve/)).toBeTruthy();
  expect(screen.queryByText(/counter it or wait/)).toBeNull();
  expect(decodeURIComponent(screen.getByRole("link").getAttribute("href")!)).toBe("mailto:sales@example.com");
  expect(screen.getByText("Agree on costs and timing")).toBeTruthy();
  expect(screen.queryByText(/tenant/)).toBeNull();
});
