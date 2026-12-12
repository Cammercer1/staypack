// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { assignmentBrand, assignmentSchema } from "@/lib/digital-proposals/assignment";
import havenlyLease from "@/lib/digital-proposals/assignments/havenly-lease.json";
import { proposalFromAppraisalReport } from "@/lib/digital-proposals/data";
import { getLeaseAppraisalPlaygroundReport } from "@/lib/lease-appraisal/leaseAppraisalPlayground";
import { monthlyToWeekly } from "@/lib/property-market";
import { HavenlyCover } from "./HavenlyCover";
import { LeaseEstimate } from "./LeaseEstimate";
import { LeaseEvidence } from "./LeaseEvidence";
import { HavenlyNextSteps } from "./HavenlyNextSteps";

const brand = assignmentBrand(assignmentSchema.parse(havenlyLease));
const track = vi.hoisted(() => vi.fn());
vi.mock("../ProposalTracking", () => ({ useProposalTracking: () => track }));
afterEach(() => { cleanup(); track.mockClear(); });

function fixture() {
  const data = proposalFromAppraisalReport(getLeaseAppraisalPlaygroundReport(), "lease", "Jordan Taylor", "havenly-lease");
  if (data.appraisal?.kind !== "lease") throw new Error("Expected a rental appraisal");
  return { data, appraisal: data.appraisal };
}

it("shows one locality and avoids an orphaned recipient line on a general appraisal", () => {
  const { data } = fixture();
  data.recipient = null;
  const assignment = assignmentSchema.parse(havenlyLease);
  const { container } = render(<HavenlyCover data={data} draft={assignment.defaults} brand={assignmentBrand(assignment)} />);
  expect(screen.getByRole("heading").textContent).toBe("1401/67 Ferny Avenue");
  expect(container.textContent?.match(/Surfers Paradise/g)).toHaveLength(1);
  expect(container.textContent).not.toMatch(/prepared for|guests/i);
});

it("converts the reviewed band and models vacancies only on the annual illustration", () => {
  const { data, appraisal } = fixture();
  const before = structuredClone(data);
  render(<LeaseEstimate brand={brand} data={data} appraisal={appraisal} title="Rent" />);
  expect(screen.getByText("$890 – $950")).toBeTruthy();
  expect(screen.getByText("Median unit rent per week")).toBeTruthy();
  expect(screen.getByText("As at 31 May 2026")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
  expect(screen.getByText("$3,857 – $4,117")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Annual" }));
  expect(screen.getByText("$46,280 – $49,400")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "One more week vacant" }));
  expect(screen.getByText("$45,390 – $48,450")).toBeTruthy();
  fireEvent.change(screen.getByRole("slider"), { target: { value: 2 } });
  expect(screen.getByText("$44,500 – $47,500")).toBeTruthy();
  expect(screen.getByText(/\$1,780 – \$1,900 less/)).toBeTruthy();
  fireEvent.change(screen.getByRole("slider"), { target: { value: 52 } });
  expect(screen.getByText("$0")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
  expect(screen.getByText("$890 – $950")).toBeTruthy();
  expect(screen.queryByRole("slider")).toBeNull();
  expect(data).toEqual(before);
});

it("opens the full assessment and selected highlights without changing pages", async () => {
  const { data, appraisal } = fixture();
  render(<LeaseEstimate brand={brand} data={data} appraisal={appraisal} title="Rent" />);
  fireEvent.click(screen.getByRole("button", { name: "How we arrived at the estimate" }));
  const dialog = await screen.findByRole("dialog", { name: "Our assessment" });
  expect(dialog.textContent).toContain(appraisal.summary);
  expect(dialog.textContent).toContain(appraisal.highlights[0]);
  expect(dialog.textContent).toContain(appraisal.methodology);
  fireEvent.click(within(dialog).getByRole("button", { name: "Close assessment" }));
});

it("uses a saved midpoint and local market conventions without manufacturing data or photos", () => {
  const { data, appraisal } = fixture();
  data.market = { country: "US", currency: "USD", rentPeriod: "month" };
  data.property.heroImageUrl = "";
  data.property.gallery = [];
  Object.assign(appraisal, { minimum: null, maximum: null, midpoint: monthlyToWeekly(3600), market: null, highlights: [], summary: "", methodology: "" });
  render(<LeaseEstimate brand={brand} data={data} appraisal={appraisal} title="Rent" />);
  expect(screen.getByText("US$3,600")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Monthly" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("button", { name: "How we arrived at the estimate" })).toBeNull();
  expect(screen.queryByText("Local rental market")).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
});

it("keeps the agent’s photo order after the cover and supports a missing image", () => {
  const { data, appraisal } = fixture();
  render(<LeaseEstimate brand={brand} data={data} appraisal={appraisal} title="Rent" />);
  expect(screen.getByRole("img").getAttribute("src")).toBe(data.property.gallery[1]);
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByText("Photo unavailable")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Previous photo" }));
  expect(screen.getByRole("img").getAttribute("src")).toBe(data.property.heroImageUrl);
  const next = screen.getByRole("button", { name: "Next photo" });
  fireEvent.keyDown(next, { key: "Home" });
  expect(screen.getByText("Photo unavailable")).toBeTruthy();
  fireEvent.keyDown(next, { key: "ArrowRight" });
  expect(screen.getByRole("img").getAttribute("src")).toBe(data.property.gallery[2]);
});

it("matches listings, disclosure and tracked index when navigating in either direction", () => {
  const { data, appraisal } = fixture();
  appraisal.comparables[1].price = 850;
  appraisal.comparables[2].price = 1000;
  appraisal.comparables[3].price = null;
  const { container, rerender } = render(<LeaseEvidence data={data} appraisal={appraisal} showRange />);
  expect(screen.getByText(/Within your/)).toBeTruthy();
  const choices = within(screen.getByRole("group", { name: "Choose a comparable rental" })).getAllByRole("button");
  fireEvent.click(choices[1]);
  expect(screen.getByText(/Below your/)).toBeTruthy();
  expect(container.querySelector("[data-proposal-comparable]")?.getAttribute("data-proposal-comparable")).toBe("1");
  fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
  expect(choices[2].getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText(/Above your/)).toBeTruthy();
  fireEvent.click(choices[3]);
  expect(screen.getByText("Price not disclosed")).toBeTruthy();
  expect(screen.queryByText(/your .* estimate/)).toBeNull();
  fireEvent.click(choices[0]);
  rerender(<LeaseEvidence data={data} appraisal={appraisal} showRange={false} />);
  expect(screen.queryByText(/Within your/)).toBeNull();
});

it("offers only approved business contacts, with an agency fallback and existing click tracking", () => {
  const { data } = fixture();
  const { rerender } = render(<HavenlyNextSteps data={data} title="Next steps" body="Talk to us" />);
  expect(screen.getByText(/Reply to the person/)).toBeTruthy();
  data.agency.email = "office@example.com";
  rerender(<HavenlyNextSteps data={data} title="Next steps" body="Talk to us" />);
  expect(screen.queryByText(/Reply to the person/)).toBeNull();
  expect(screen.getByRole("link").textContent).toBe("office@example.com");
  data.agents = [{ name: "Sam", role: "Property manager", phone: "0412345678", email: "", photoUrl: "" }];
  rerender(<HavenlyNextSteps data={data} title="Next steps" body="Talk to us" />);
  expect(screen.queryByText("office@example.com")).toBeNull();
  const link = screen.getByRole("link", { name: "Call Sam" });
  link.addEventListener("click", event => event.preventDefault());
  fireEvent.click(link);
  expect(track).toHaveBeenCalledWith("action", "contact-phone");
});
