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
    const rentFields = page.getByRole("spinbutton", { name: /^Weekly (min|max|midpoint) / });
    await expect(rentFields).toHaveCount(3);
    const positions = await rentFields.evaluateAll(inputs => inputs.map(input => {
      const label = (input as HTMLInputElement).labels![0];
      const { x, y, height } = input.getBoundingClientRect();
      return { x, y, height, lines: label.offsetHeight / parseFloat(getComputedStyle(label).lineHeight) };
    }));
    expect(positions.every(field => field.lines === 1 && field.height >= 44)).toBe(true);
    if (width === 1440) expect(new Set(positions.map(field => field.y)).size).toBe(1);
    else expect(new Set(positions.map(field => field.x)).size).toBe(1);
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
      await button("Share proposal").click();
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

for (const width of [1440, 320]) {
  test(`rental links and documents stay private until publication at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 660 : 900 });
    const unexpected: string[] = [];
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) unexpected.push(request.method()); });
    page.on("pageerror", error => unexpected.push(error.message));
    await openRental(page);
    const calls = page.getByTestId("mock-requests");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const docs = page.getByRole("tab", { name: "Links & documents" });
    const preview = page.getByTestId("multi-page-proposal");
    await page.getByRole("button", { name: /21 Sample Avenue/ }).click();
    await button("Confirm & review rent").click();
    await button("Review proposal").click();
    await expect(button("Add a contract, PDF or link")).toBeVisible();
    if (width === 320) await button("Links & documents").click();
    else await docs.click();
    await expect(docs).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", { name: /Upload PDF/ })).toBeInViewport();
    await page.getByRole("button", { name: /Add signing link/ }).click();
    const dialog = page.getByRole("dialog", { name: "Add a signing link" });
    await expect(dialog.getByLabel("Link type")).toHaveValue("sign");
    await expect(dialog.getByLabel("Link URL")).toBeFocused();
    await expect(button("Add link")).toBeInViewport();
    await dialog.getByLabel("Link URL").fill("http://example.test/contract");
    await button("Add link").click();
    await expect(dialog.getByRole("alert")).toContainText("HTTPS");
    await dialog.getByLabel("Link URL").fill("https://example.test/contract");
    await button("Add link").click();
    await expect(preview.getByRole("link", { name: /Review & sign agreement/ })).toHaveAttribute("href", "https://example.test/contract");
    await page.getByLabel("Upload PDF · up to 4 MB").setInputFiles({
      name: "Fees.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nSynthetic fee schedule"),
    });
    await expect(page.getByRole("checkbox", { name: "Include Fees.pdf" })).toBeChecked();
    await button("Preview in proposal").click();
    await expect(preview.getByRole("link", { name: /Fees.pdf/ })).toBeInViewport();
    await expect(preview.getByRole("link", { name: /Review & sign agreement/ })).toBeInViewport();
    if (width === 320) {
      await button("Back to links & documents").click();
      await expect(docs).toBeFocused();
    }
    await fits(page);
    await button("Back to sharing").click();
    await expect(button("Manage 1 link · 1 PDF")).toBeVisible();
    await expect(calls).not.toContainText("/proposal/publish");
    await button("Publish proposal").click();
    await expect(button("Copy link")).toBeEnabled();
    await button("Manage 1 link · 1 PDF").click();
    await page.getByRole("checkbox", { name: "Include Fees.pdf" }).uncheck();
    await expect(preview.getByRole("link", { name: /Fees.pdf/ })).toHaveCount(0);
    await page.getByRole("tab", { name: "Share proposal" }).click();
    await expect(button("Manage 1 link")).toBeVisible();
    await expect(button("Update published proposal")).toBeEnabled();
    await expect(page.getByText("Changes ready to publish", { exact: true })).toBeVisible();
    expect((await calls.textContent())!.match(/\/proposal\/publish/g)).toHaveLength(1);
    await fits(page);
    expect(unexpected).toEqual([]);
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

for (const width of [1440, 320]) {
  test(`agents can add themselves and a colleague before sharing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 660 : 900 });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) errors.push("Unmocked request"); });
    await openRental(page);
    const calls = page.getByTestId("mock-requests");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const agents = page.getByRole("region", { name: "Proposal agents" });
    await page.getByRole("button", { name: /21 Sample Avenue/ }).click();
    await button("Confirm & review rent").click();
    await button("Review proposal").click();
    if (width === 320) await button("Share proposal").click();
    await expect(button("Add me")).toBeInViewport();
    await expect(button("Add agents")).toBeInViewport();
    await button("Add me").click();
    await expect(agents).toContainText("Alex Morgan (you)");
    await expect(button("Add me")).toHaveCount(0);
    await expect(button("Edit agents")).toBeFocused();
    await button("Edit agents").click();
    const dialog = page.getByRole("dialog", { name: "Choose proposal agents" });
    await expect(dialog.getByLabel("Attach Alex Morgan")).toBeChecked();
    await dialog.getByLabel("Search agents").fill("Taylor");
    await dialog.getByLabel("Attach Taylor Lee").check();
    await button("Cancel").click();
    await expect(agents).not.toContainText("Taylor Lee");
    await expect(button("Edit agents")).toBeFocused();
    await button("Edit agents").click();
    await dialog.getByLabel("Attach Taylor Lee").check();
    await expect(dialog.getByLabel("Attach Sam Rivera")).toBeDisabled();
    await expect(button("Update agents")).toBeInViewport();
    await button("Update agents").click();
    await expect(agents).toContainText("Taylor Lee");
    await fits(page);
    await page.getByRole("tab", { name: "Links & documents" }).click();
    const preview = page.getByTestId("multi-page-proposal");
    await expect(preview.getByRole("link", { name: "Email Alex Morgan" })).toHaveAttribute("href", "mailto:alex%40example.test");
    await expect(preview.getByRole("link", { name: "Email Taylor Lee" })).toHaveAttribute("href", "mailto:taylor%40example.test");
    await expect(preview).not.toContainText("(you)");
    await button("Back to sharing").click();
    await expect(calls).not.toContainText("/proposal/publish");
    await button("Publish proposal").click();
    await expect(button("Copy link")).toBeEnabled();
    await button("Edit agents").click();
    await dialog.getByLabel("Attach Alex Morgan").uncheck();
    await button("Update agents").click();
    await expect(agents).not.toContainText("Alex Morgan");
    await expect(agents).toContainText("Taylor Lee");
    await expect(button("Add me")).toBeEnabled();
    await expect(button("Update published proposal")).toBeEnabled();
    expect((await calls.textContent())!.match(/\/proposal\/publish/g)).toHaveLength(1);
    await fits(page);
    expect(errors).toEqual([]);
  });
}
