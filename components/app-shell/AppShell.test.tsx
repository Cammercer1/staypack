// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

vi.mock("next/navigation", () => ({ usePathname: () => "/short-term-rentals/appraisals/test" }));
vi.mock("@/components/auth/LogoutButton", () => ({ LogoutButton: () => <button>Log out</button> }));
beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(cleanup);

it("keeps the STR workspace discoverable and active from an appraisal", () => {
  render(<AppShell>Appraisal</AppShell>);
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  const link = within(nav).getByRole("link", { name: "Short-Term Rentals" });
  expect(link.getAttribute("href")).toBe("/short-term-rentals");
  expect(link.getAttribute("aria-current")).toBe("page");
  for (const [name, href] of [["All appraisals", "/appraisals"], ["Rental appraisals", "/appraisals/rental"], ["Sales appraisals", "/appraisals/sales"]]) expect(within(nav).getByRole("link", { name }).getAttribute("href")).toBe(href);
  expect(within(nav).getByRole("link", { name: "Contacts" }).getAttribute("href")).toBe("/contacts");
  expect(within(nav).queryByRole("link", { name: "Listings" })).toBeNull();
  expect(within(nav).getByRole("link", { name: "Brochures" }).getAttribute("href")).toBe("/brochures");
  expect(within(nav).getByRole("link", { name: "STR calculator" }).getAttribute("href")).toBe("/marketing/str-calculator");
  expect(screen.getByRole("link", { name: "Create" }).getAttribute("href")).toBe("/create");
  expect(within(nav).getByRole("link", { name: "Social media" }).getAttribute("href")).toBe("/social");
});

it("includes STR in the mobile navigation too", async () => {
  render(<AppShell>Appraisal</AppShell>);
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  const dialog = await screen.findByRole("dialog", { name: "Workspace navigation" });
  expect(within(dialog).getByRole("link", { name: "Contacts" }).getAttribute("href")).toBe("/contacts");
  expect(within(dialog).getByRole("link", { name: "STR calculator" }).getAttribute("href")).toBe("/marketing/str-calculator");
  expect(within(dialog).getByRole("link", { name: "Social media" }).getAttribute("href")).toBe("/social");
  expect(within(dialog).getByRole("link", { name: "Short-Term Rentals" }).getAttribute("href")).toBe("/short-term-rentals");
});

it.each(["owner", "admin", "member"] as const)("shows the correct office navigation for %s", role => {
  render(<AppShell role={role} billing>Workspace</AppShell>);
  const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
  expect(nav.getByRole("link", { name: "Team" }).getAttribute("href")).toBe(role === "member" ? "/settings/agents" : "/settings/team");
  expect(Boolean(nav.queryByRole("link", { name: "Billing" }))).toBe(role === "owner");
  expect(Boolean(nav.queryByRole("link", { name: "Agency settings" }))).toBe(role !== "member");
  expect(Boolean(nav.queryByRole("link", { name: "Brand settings" }))).toBe(role !== "member");
});

it("keeps billing out of the menu when disabled", () => {
  render(<AppShell role="owner" billing={false}>Workspace</AppShell>);
  expect(screen.queryByRole("link", { name: "Billing" })).toBeNull();
});
