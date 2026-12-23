import { expect, test, type Page } from "@playwright/test";

async function openAppraisal(page: Page, kind = "rental") {
  await page.goto("/dev/branch-preview");
  await page.getByRole("button", { name: "Start mock test session" }).click();
  await page.getByLabel("Test screen").selectOption(kind + "-journey");
  await expect(page.getByRole("combobox", { name: "Property address" })).toBeVisible();
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

for (const kind of ["sales", "rental"]) {
  const sales = kind === "sales";
  test(`${kind} saved property opens with a cover and accepts a replacement upload`, async ({ page }) => {
    await page.setViewportSize({ width: sales ? 320 : 390, height: 780 });
    await openAppraisal(page, kind);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByRole("button", { name: /21 Sample Avenue/ }).click();
    await expect(page.getByText("2 photos selected")).toBeVisible();
    await expect(page.getByAltText("Selected cover")).toHaveAttribute("src", /property-exterior/);
    await button(sales ? "Confirm & review sales" : "Confirm & review rent").click();
    await button("Review proposal").click();
    const cover = page.getByTestId("multi-page-proposal").locator('[aria-label="Property introduction"] img').first();
    await expect(cover).toHaveAttribute("src", /property-exterior/);
    await expect.poll(() => cover.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await button("Photos").click();
    const dialog = page.getByRole("dialog", { name: "Proposal photos" });
    await expect(dialog.getByRole("status", { name: "Selected proposal photos" })).toHaveText("2 of 25 photos selected");
    await expect(button("Show older photos (1)")).toBeVisible();
    await expect(dialog.getByRole("article")).toHaveCount(2);
    await button("Show older photos (1)").click();
    await expect(dialog.getByRole("article")).toHaveCount(3);
    await button("Hide older photos").click();
    await dialog.getByLabel("Choose photos to upload").setInputFiles("public/marketing/property-interior.webp");
    await expect(dialog.getByText(/added to the property library/)).toBeVisible();
    const firstPhoto = dialog.getByRole("article").first();
    await expect(firstPhoto.getByRole("button", { name: "Photo 1 is the cover photo" })).toBeVisible();
    await expect(firstPhoto.getByRole("img")).toHaveAttribute("src", /property-exterior/);
    await button("Make photo 2 the cover").click();
    await expect(firstPhoto.getByRole("img")).toHaveAttribute("src", /property-interior.webp\?upload=1/);
    await button("Save photos").click();
    await expect(cover).toHaveAttribute("src", /property-interior.webp\?upload=1/);
    await button("Photos").click();
    await expect(dialog.getByRole("status", { name: "Selected proposal photos" })).toHaveText("3 of 25 photos selected");
    await expect(firstPhoto.getByRole("button", { name: "Photo 1 is the cover photo" })).toHaveAttribute("aria-pressed", "true");
    await expect(firstPhoto.getByRole("img")).toHaveAttribute("src", /property-interior.webp\?upload=1/);
    await expect(button("Show older photos (1)")).toBeVisible();
    await button("Cancel").click();
    await fits(page);
    const calls = page.getByTestId("mock-requests");
    await expect(calls).not.toContainText("/proposal/publish");
    await expect(calls).not.toContainText("/evidence/enrich");
    await button("Publish proposal").click();
    await expect(button("Copy link")).toBeEnabled();
  });

  test(`${kind} submits the address on the first tap with the suggestions still open`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAppraisal(page, kind);
    const input = page.getByRole("combobox", { name: /Property address/ });
    await input.fill("78 Sample Street, Manly NSW 2095");
    await expect(page.getByRole("option", { name: /78 Sample Street/ })).toBeVisible();
    const find = page.getByRole("button", { name: "Find property" });
    const bounds = (await find.boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down();
    expect((await find.boundingBox())!.y).toBeCloseTo(bounds.y);
    await page.mouse.up();
    await expect(page.getByRole("heading", { name: "Property details" })).toBeVisible();
    await expect(page.getByAltText("Selected cover")).toBeVisible();
    await fits(page);
  });

  test(`${kind} mobile search and historical photo review`, async ({ page }) => {
    await page.setViewportSize({ width: sales ? 390 : 320, height: 740 });
    await openAppraisal(page, kind);
    const input = page.getByRole("combobox", { name: /Property address/ });
    await input.fill("Wrong address");
    await page.getByRole("button", { name: "Clear property search" }).click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
    await input.fill("78 Sample Street, Manly NSW 2095");
    await page.getByRole("option", { name: /78 Sample Street/ }).waitFor();
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect(page.getByRole("heading", { name: "Property details" })).toBeFocused();
    const summary = page.locator("summary").filter({ hasText: "Change photos" });
    await expect(summary).toContainText("3 photos selected");
    await expect(summary.getByAltText("Selected cover")).toHaveAttribute("src", /property-exterior/);
    await summary.click();
    const picker = page.getByRole("region", { name: "Property photos" });
    await expect(picker.getByRole("note")).toContainText(/Sale photos from 13 June? 2025/);
    const spacing = (await picker.boundingBox())!.y - await summary.evaluate(el => el.getBoundingClientRect().bottom);
    expect(spacing).toBeGreaterThanOrEqual(16);
    const contrast = await picker.getByRole("note").evaluate(el => {
      // Read the rendered sRGB values so a pale warning on a soft background fails.
      const style = getComputedStyle(el);
      const luminance = (rgb: string) => {
        const [r, g, b] = rgb.match(/[\d.]+/g)!.map(value => {
          const c = Number(value) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const fg = luminance(style.color);
      const bg = luminance(style.backgroundColor);
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    const cover = picker.getByRole("button", { name: "Make photo 2 the cover" });
    expect((await cover.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await cover.click();
    await expect(cover).toHaveAttribute("aria-pressed", "true");
    await expect(picker.getByRole("status")).toHaveText("3 of 25 selected");
    await fits(page);
    await picker.getByRole("button", { name: "Done" }).click();
    await expect(picker).toBeHidden();
    await expect(page.locator("summary").filter({ hasText: "3 photos selected" })).toBeFocused();
    await page.getByText("Floor plans (2)", { exact: true }).click();
    await expect(page.getByRole("link", { name: /Floor plan 1.*13 June? 2025/ })).toBeVisible();
    const older = page.getByText("Older floor plans (1)");
    await expect(older).toBeVisible();
    await expect(page.getByAltText("Floor plan 2")).toBeHidden();
    await older.click();
    await expect(page.getByAltText("Floor plan 2")).toBeVisible();
    await fits(page);
  });

  test(`${kind} evidence review preserves the entered guide`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await openAppraisal(page, kind);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await page.getByRole("combobox", { name: "Property address" }).fill("78 Sample Street, Manly NSW 2095");
    await page.getByRole("option", { name: /78 Sample Street/ }).click();
    await button(sales ? "Confirm & find sales" : "Confirm & find rentals").click();
    const field = (name: string) => page.getByLabel(`${sales ? "Price" : "Weekly"} ${name} ($)`);
    await field("min").fill(sales ? "1100000" : "680");
    await field("max").fill(sales ? "1400000" : "820");
    await expect(page.getByText(sales ? /Recent sales of 8 similar/ : /Asking rents for 8 similar/)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/\b(?:Domain|AVM|RapidAPI)\b/i);
    await fits(page);
    await button(sales ? "Review sales" : "Review rentals").click();
    await expect(page.getByRole("heading", { name: "Featured comparables" })).toBeFocused();
    await button("Keep guide").click();
    await expect(button("Keep guide")).toHaveCount(0);
    await expect(field("midpoint")).toHaveValue(sales ? "1250000" : "750");
    await field("midpoint").fill(sales ? "1200000" : "720");
    await expect(button("Keep guide")).toBeVisible();
    await expect(button("Review proposal")).toBeEnabled();
  });

  for (const width of sales ? [320, 390, 640, 768, 1024, 1280, 1440, 1920] : [1440, 390, 320]) {
    test(`${kind} from one address to a confirmed link at ${width}px`, async ({ page, context }) => {
      const errors: string[] = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("request", request => {
        if (new URL(request.url()).pathname.startsWith("/api/")) errors.push("Unmocked appraisal request");
      });
      await page.setViewportSize({ width, height: width === 320 ? 660 : 844 });
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await openAppraisal(page, kind);
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const calls = page.getByTestId("mock-requests");
      await page.getByRole("combobox", { name: "Property address" }).fill("78 Sample Street, Manly NSW 2095");
      await page.getByRole("option", { name: /78 Sample Street/ }).click();
      await expect(page.getByLabel("Street address")).toHaveValue("78 Sample Street");
      await expect(calls).not.toContainText("POST /api/appraisals");
      await fits(page);
      await button(sales ? "Confirm & find sales" : "Confirm & find rentals").click();
      await expect(button("Review proposal")).toBeEnabled();
      await expect(page.getByLabel(sales ? "Price min ($)" : "Weekly min ($)")).toBeVisible();
      const guideFields = page.getByRole("spinbutton", { name: /^(Weekly|Price) (min|max|midpoint) / });
      await expect(guideFields).toHaveCount(3);
      const positions = await guideFields.evaluateAll(inputs => inputs.map(input => {
        const label = (input as HTMLInputElement).labels![0];
        const { x, y, height } = input.getBoundingClientRect();
        return { x, y, height, lines: label.offsetHeight / parseFloat(getComputedStyle(label).lineHeight) };
      }));
      expect(positions.every(field => field.lines === 1 && field.height >= 44)).toBe(true);
      if (!sales && width === 1440) expect(new Set(positions.map(field => field.y)).size).toBe(1);
      else if (width < 640) expect(new Set(positions.map(field => field.x)).size).toBe(1);
      if (sales) {
        await expect(page.getByRole("button", { name: /4. Get link/ })).toHaveCount(0);
        await guideFields.first().fill("2700000");
        await button("Review estimate").click();
        await expect(guideFields.first()).toBeFocused();
        await guideFields.first().fill("2300000");
        await expect(guideFields.last()).toHaveValue("2450000");
        await guideFields.last().fill("2400000");
        await guideFields.first().fill("2350000");
        await expect(guideFields.last()).toHaveValue("2400000");
        await guideFields.last().fill("");
        await guideFields.first().fill("2300000");
        await expect(guideFields.last()).toHaveValue("2450000");
      } else {
        await expect(page.getByText(/Selected median asking rent/)).toBeVisible();
        const original = await guideFields.first().inputValue();
        const midpoint = await guideFields.last().inputValue();
        await guideFields.first().fill(String(Number(original) + 10));
        await expect(page.getByText(/guide uses your entered figures/)).toBeVisible();
        await guideFields.first().fill(original);
        await expect(guideFields.last()).toHaveValue(midpoint);
        await expect(page.getByText(/guide uses your entered figures/)).toHaveCount(0);
      }
      // Notifications must never cover the sticky action on a small screen.
      await button("Review proposal").scrollIntoViewIfNeeded();
      expect(await button("Review proposal").evaluate(button => {
        const box = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      })).toBe(true);
      const comps = page.getByRole("button", { name: /Coast Street/ });
      if (!sales) {
        await expect(comps).toHaveCount(6);
        const search = page.getByRole("searchbox", { name: "Search comparables" });
        await search.fill("27 Coast");
        await expect(comps).toHaveCount(1);
        await button("Selected (6)").click();
        await expect(search).toHaveValue("");
        await expect(comps).toHaveCount(6);
        await button("Browse alternatives (8)").click();
        await search.fill("27 Coast");
        await comps.first().click();
        const dialog = page.getByRole("dialog", { name: "Replace which rental?" });
        await expect(dialog).toBeVisible();
        await fits(page);
        await dialog.getByRole("button", { name: /20 Coast Street/ }).click();
        await expect(search).toHaveValue("27 Coast");
        await expect(comps.first()).toHaveAttribute("aria-pressed", "true");
        await button("Undo").click();
        await expect(comps.first()).toHaveAttribute("aria-pressed", "false");
        await search.clear();
        const originalMin = await guideFields.first().inputValue();
        await guideFields.first().fill("9000");
        await expect(page.getByText(/Minimum must not exceed maximum/)).toBeVisible();
        await expect(page.getByText("Guide range:", { exact: false })).toHaveCount(0);
        await guideFields.first().fill(originalMin);
      }
      await expect(comps).toHaveCount(8);
      await comps.last().scrollIntoViewIfNeeded();
      await expect(button("Review proposal")).toBeInViewport();
      await fits(page);
      await button("Review proposal").click();
      await expect(page.getByTestId("multi-page-proposal")).toBeVisible();
      await expect(page.getByTestId("multi-page-proposal").locator('[aria-label="Property introduction"] img').first()).toHaveAttribute("src", /property-exterior/);
      await expect(button("Publish proposal")).toBeEnabled();
      if (!sales) await expect(calls).toContainText(/PUT .*\/proposal/);
      await expect(calls).not.toContainText("/proposal/publish");
      if (width < 1280) {
        await button("Share proposal").click();
        await expect(button("Publish proposal")).toBeInViewport();
        await expect(calls).not.toContainText("/proposal/publish");
      }
      const warning = page.getByText(/Anyone with the link can view/);
      await expect(warning).toBeVisible();
      // The step scrolls smoothly. Measure both elements in one frame so the
      // scroll offset cannot change between the two reads.
      const publish = await button("Publish proposal").elementHandle();
      const gap = await warning.evaluate((notice, action) =>
        action.getBoundingClientRect().top - notice.getBoundingClientRect().bottom, publish);
      expect(gap).toBeGreaterThanOrEqual(0);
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
}

for (const width of [1440, 320]) {
  test(`rental links and documents stay private until publication at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 660 : 900 });
    const unexpected: string[] = [];
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) unexpected.push(request.method()); });
    page.on("pageerror", error => unexpected.push(error.message));
    await openAppraisal(page);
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
  await openAppraisal(page);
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
  await expect(page.getByRole("button", { name: "Selected (5)" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Browse alternatives (8)" }).click();
  await page.getByRole("button", { name: /26 Coast Street/ }).click();
  await page.getByRole("button", { name: "Selected (6)" }).click();
  await expect(page.getByRole("button", { name: /26 Coast Street/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /20 Coast Street/ })).toHaveCount(0);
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

test("saved sales evidence can be changed without a second search or early publication", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.route("**/marketing/property-interior.webp", route => route.abort());
  await openAppraisal(page, "sales");
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  await button(/21 Sample Avenue/).click();
  await button("Confirm & review sales").click();
  await expect(button("Review proposal")).toBeEnabled();
  // Resize the same draft across grid and sharing breakpoints, then finish in landscape.
  const widths = [360, 375, 414, 600, 639, 767, 820, 960, 1023, 1025, 1180, 1279, 1366, 1536, 2560, 844];
  async function checkLayout() {
    for (const width of widths) {
      await page.setViewportSize({ width, height: width === 844 ? 390 : 800 });
      await fits(page);
    }
  }
  await checkLayout();
  await button(/21 Coast Street/).scrollIntoViewIfNeeded();
  await expect(button(/21 Coast Street/).locator('[aria-label="No property photo"]')).toBeVisible();
  await expect.poll(() => button(/20 Coast Street/).locator("img").evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await button(/20 Coast Street/).click();
  await button(/26 Coast Street/).click();
  await button("1. Confirm property").click();
  await button("Keep editing").click();
  await expect(button(/26 Coast Street/)).toHaveAttribute("aria-pressed", "true");
  await fits(page);
  await button("Review proposal").click();
  await expect(page.getByTestId("multi-page-proposal")).toBeVisible();
  await checkLayout();
  await button("Edit proposal").click();
  await expect(button(/Edit pages/)).toBeVisible();
  await button("Review & share").click();
  await expect(button("Publish proposal")).toBeEnabled();
  await fits(page);
  await expect(page.getByTestId("mock-requests")).not.toContainText("/evidence/enrich");
  await expect(page.getByTestId("mock-requests")).not.toContainText("/proposal/publish");
});

for (const kind of ["sales", "rental"]) test(`editing a ${kind} appraisal starts one new search after confirming the changed details`, async ({ page }) => {
  await openAppraisal(page, kind);
  const calls = page.getByTestId("mock-requests");
  await page.getByRole("button", { name: /21 Sample Avenue/ }).click();
  await page.getByRole("button", { name: "Edit for this appraisal" }).click();
  await page.getByLabel("Bedrooms").fill("3");
  await expect(calls).not.toContainText("/evidence/enrich");
  await page.getByRole("button", { name: kind === "sales" ? "Confirm & review sales" : "Confirm & review rentals" }).first().click();
  await expect(page.getByRole("button", { name: "Review proposal" })).toBeEnabled();
  const requests = (await calls.textContent())!.split("\n");
  for (const path of ["/property", "/evidence/enrich", "/evidence/jobs/search"]) {
    expect(requests.filter(line => line.endsWith(path)), path).toHaveLength(1);
  }
  expect(requests.filter(line => line.startsWith("PATCH /api/listings"))).toHaveLength(0);
});

test("manual rental entry identifies missing fields before making a record", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await openAppraisal(page);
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
    await openAppraisal(page);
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
