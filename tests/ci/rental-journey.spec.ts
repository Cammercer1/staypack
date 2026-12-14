import { expect, test, type Page } from "@playwright/test";

async function openRental(page: Page) {
  await page.goto("/dev/branch-preview");
  await page.getByRole("button", { name: "Start mock test session" }).click();
  await page.getByLabel("Test screen").selectOption("rental-journey");
  await expect(page.getByRole("combobox", { name: "Property address" })).toBeVisible();
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

for (const width of [1440, 390, 320]) {
  test(`rental from one address to a confirmed link at ${width}px`, async ({ page, context }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", request => {
      if (new URL(request.url()).pathname.startsWith("/api/")) errors.push("Unmocked rental request");
    });
    await page.setViewportSize({ width, height: width === 320 ? 660 : 844 });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openRental(page);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const calls = page.getByTestId("mock-requests");
    await page.getByRole("combobox", { name: "Property address" }).fill("78 Sample Street, Manly NSW 2095");
    await page.getByRole("option", { name: /78 Sample Street/ }).click();
    await expect(page.getByLabel("Street address")).toHaveValue("78 Sample Street");
    await expect(calls).not.toContainText("POST /api/appraisals");
    await fits(page);
    await button("Confirm & find rentals").click();
    await expect(button("Review proposal")).toBeEnabled();
    await expect(page.getByLabel("Weekly min ($)")).toBeVisible();
    // Notifications must never cover the sticky action on a small screen.
    await button("Review proposal").scrollIntoViewIfNeeded();
    expect(await button("Review proposal").evaluate(button => {
      const box = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    })).toBe(true);
    const comps = page.getByRole("button", { name: /Coast Street/ });
    await expect(comps).toHaveCount(8);
    await comps.last().scrollIntoViewIfNeeded();
    await expect(button("Review proposal")).toBeInViewport();
    await fits(page);
    await button("Review proposal").click();
    await expect(page.getByTestId("multi-page-proposal")).toBeVisible();
    await expect(button("Publish proposal")).toBeEnabled();
    await expect(calls).not.toContainText("/proposal/publish");
    if (width < 1280) {
      await button("Link & PDF").click();
      await expect(button("Publish proposal")).toBeInViewport();
      await expect(calls).not.toContainText("/proposal/publish");
    }
    const warning = page.getByText(/Anyone with the link can view/);
    await expect(warning).toBeVisible();
    expect((await warning.boundingBox())!.y).toBeLessThan((await button("Publish proposal").boundingBox())!.y);
    await fits(page);
    await button("Publish proposal").click();
    await expect(button("Copy link")).toBeEnabled();
    await expect(page.getByText("Preparing PDF…", { exact: true })).toBeVisible();
    await expect(button("Prepare PDF")).toBeDisabled();
    await button("Copy link").click();
    await expect(button("Link copied")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await page.getByLabel("Client share link").inputValue());
    await expect(page.getByRole("link", { name: "Download PDF" })).toBeVisible();
    await fits(page);
    const requests = (await calls.textContent())!.split("\n");
    for (const path of ["POST /api/listings", "POST /api/appraisals", "/evidence/enrich", "/evidence/data", "/prepare", "/proposal/publish", "/proposal/pdf"]) {
      expect(requests.filter(line => line.endsWith(path)), path).toHaveLength(1);
    }
    await page.getByText("Link settings & history").click();
    await button("Revoke link").click();
    await button("Revoke access").click();
    await expect(page.getByLabel("Client share link")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("saved rental reuses evidence, preserves edits, and validates the range before review", async ({ page }) => {
  await openRental(page);
  await page.getByRole("combobox", { name: "Property address" }).fill("21 Sample Ave, Manly NSW 2095");
  await page.getByRole("button", { name: /21 Sample Avenue/ }).click();
  await page.getByRole("button", { name: "Confirm & review rent" }).click();
  const low = page.getByLabel("Weekly min ($)");
  const mid = page.getByLabel("Weekly midpoint ($)");
  await low.fill("");
  await mid.fill("");
  await expect(page.getByText("Enter a rent range or a midpoint before reviewing the proposal.")).toBeVisible();
  await low.fill("1450");
  await page.getByRole("button", { name: "Review estimate", exact: true }).click();
  await expect(low).toBeFocused();
  await low.fill("1250");
  await expect(mid).toHaveValue("1325");
  await mid.fill("1310");
  await low.fill("1240");
  await expect(mid).toHaveValue("1310");
  await page.getByRole("button", { name: /20 Coast Street/ }).click();
  await page.getByRole("button", { name: /26 Coast Street/ }).click();
  await page.getByRole("button", { name: "1. Confirm property" }).click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(low).toHaveValue("1240");
  await page.getByRole("button", { name: "Review proposal" }).click();
  await expect(page.getByTestId("multi-page-proposal")).toBeVisible();
  await page.getByRole("button", { name: "Edit proposal" }).click();
  await expect(page.getByRole("button", { name: /Edit pages/ })).toBeVisible();
  await page.getByRole("button", { name: "Review & share" }).click();
  await expect(page.getByRole("button", { name: "Publish proposal" })).toBeVisible();
  await page.getByRole("button", { name: "Add client" }).click();
  await page.getByRole("button", { name: "Add new contact" }).click();
  await page.getByLabel("Contact name").fill("Sample Owner");
  await page.getByRole("button", { name: "Save contact details" }).click();
  await expect(page.getByRole("button", { name: "Change client" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish proposal" })).toBeEnabled();
  const requests = await page.getByTestId("mock-requests").textContent();
  expect(requests).not.toMatch(/POST \/api\/listings(?:\/lookup)?\n|\/evidence\/enrich|\/proposal\/publish/);
});

test("editing an appraisal starts one new search after confirming the changed details", async ({ page }) => {
  await openRental(page);
  const calls = page.getByTestId("mock-requests");
  await page.getByRole("button", { name: /21 Sample Avenue/ }).click();
  await page.getByRole("button", { name: "Edit for this appraisal" }).click();
  await page.getByLabel("Bedrooms").fill("3");
  await expect(calls).not.toContainText("/evidence/enrich");
  await page.getByRole("button", { name: "Confirm & review rentals" }).first().click();
  await expect(page.getByRole("button", { name: "Review proposal" })).toBeEnabled();
  const requests = (await calls.textContent())!.split("\n");
  for (const path of ["/property", "/evidence/enrich", "/evidence/jobs/search"]) {
    expect(requests.filter(line => line.endsWith(path)), path).toHaveLength(1);
  }
  expect(requests.filter(line => line.startsWith("PATCH /api/listings"))).toHaveLength(0);
});

test("manual rental entry identifies missing fields before making a record", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await openRental(page);
  await page.getByRole("button", { name: "Enter details manually" }).click();
  await page.getByRole("button", { name: "Confirm & find rentals" }).click();
  await expect(page.getByLabel("Street address")).toBeFocused();
  await expect(page.getByText("Enter the suburb")).toBeVisible();
  await expect(page.getByText("Enter 1 to 50 bedrooms")).toBeVisible();
  await expect(page.getByTestId("mock-requests")).not.toContainText("POST /api/appraisals");
  await fits(page);
});
