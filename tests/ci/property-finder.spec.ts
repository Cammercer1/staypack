import { expect, test, type Page } from "@playwright/test";

async function openFinder(page: Page, screen: string, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/dev/branch-preview");
  await page.getByRole("button", { name: "Start mock test session" }).click();
  await page.getByLabel("Test screen").selectOption(screen);
  const input = page.getByRole("combobox", { name: /Property address/ });
  await expect(input).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recently used properties" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import or add property" })).toHaveCount(0);
  return input;
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

for (const screen of ["listing-finder", "brochure-finder", "social-finder"]) {
  test(`${screen} finds an exact unit on mobile with the suggestions open`, async ({ page }) => {
    const input = await openFinder(page, screen, 390);
    await input.fill("34/10-12 Sample Street, Manly NSW 2095");
    await expect(page.getByRole("option", { name: /34\/10-12 Sample/ })).toBeVisible();
    const find = page.getByRole("button", { name: "Find property", exact: true });
    await find.scrollIntoViewIfNeeded();
    const box = (await find.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    expect((await find.boundingBox())!.y).toBeCloseTo(box.y);
    await page.mouse.up();
    await expect(page.getByLabel("Street address")).toHaveValue("34/10-12 Sample Street");
    await expect(page.getByLabel("Property type")).toHaveValue("Apartment");
    await expect(page.getByText("Floor plans (2)", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: screen === "listing-finder" ? "Create listing" : "Save property and continue" })).toBeEnabled();
    await expect(page.getByTestId("mock-requests")).not.toContainText("POST /api/appraisals");
    await fits(page);
  });
}

test.describe("Mobile touch", () => {
  test.use({ isMobile: true, hasTouch: true });

  test("the first character keeps the field in place when the keyboard only shrinks the visual viewport", async ({ page }) => {
    const input = await openFinder(page, "str-journey", 390);
    await input.tap();
    // Desktop emulation has no soft keyboard. Keep the layout viewport tall
    // and simulate the smaller, panned area above an iPhone keyboard.
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      Object.defineProperties(viewport, { height: { value: 335 }, offsetTop: { value: 146 } });
      viewport.dispatchEvent(new Event("resize"));
    });
    const top = () => input.evaluate(el => el.getBoundingClientRect().top - window.visualViewport!.offsetTop);
    await expect.poll(top).toBeLessThanOrEqual(335 - 48);
    const start = await top();
    expect(start).toBeGreaterThanOrEqual(64);
    // Type without a locator so Playwright doesn't scroll the input into view for us.
    await page.keyboard.type("7");
    await expect(page.getByText("Recently used properties")).toHaveCount(0);
    expect(await top()).toBeCloseTo(start, 0);
    await page.keyboard.type("8 Sa");
    await expect(page.getByRole("listbox")).toBeVisible();
    expect(await top()).toBeCloseTo(start, 0);
    await expect(input).toBeFocused();
  });

  for (const kind of ["str", "rental", "sales"]) {
    test(`${kind} changes a saved property without a draft recovery notice`, async ({ page }) => {
      const input = await openFinder(page, kind + "-journey", 390);
      const address = "21 Sample Avenue, Manly NSW 2095";
      await input.fill(address);
      await page.getByRole("button", { name: "Use saved property" }).tap();
      await page.getByRole("button", { name: "Change property" }).tap();
      await expect(input).toHaveValue(address);
      await expect(page.getByText(/unfinished listing has been restored/)).toHaveCount(0);
      await page.getByRole("button", { name: "Clear property search" }).tap();
      await expect(page.getByRole("heading", { name: "Recently used properties" })).toBeVisible();
    });

    test(`${kind} keeps typing and the active suggestion clear of the mobile header`, async ({ page }) => {
      const input = await openFinder(page, kind + "-journey", 390);
      await input.tap();
      await page.setViewportSize({ width: 390, height: 300 });
      const visible = () => input.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return rect.top >= 64 && rect.bottom <= innerHeight;
      });
      await expect.poll(visible).toBe(true);
      await page.keyboard.type("21 S");
      await expect(page.getByRole("heading", { name: "Saved properties" })).toBeVisible();
      const option = page.getByRole("option", { name: /78 Sample Street/ });
      await expect(option).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await expect(option).toHaveAttribute("aria-selected", "true");
      await expect(option).toBeInViewport({ ratio: 0.95 });
      expect(await visible()).toBe(true);
      await page.keyboard.type("a");
      await expect(input).toHaveValue("21 Sa");
      await expect(option).toBeVisible();
      await expect(input).toBeFocused();
      expect(await visible()).toBe(true);
    });

    test(`${kind} opens the exact apartment on the first tap near the end of the page`, async ({ page }) => {
      const input = await openFinder(page, kind + "-journey", 390);
      await input.fill("34/10-12 Sample Street, Manly NSW 2095");
      await expect(page.getByRole("option", { name: /34\/10-12 Sample/ })).toBeVisible();
      await page.getByRole("button", { name: "Find property", exact: true }).tap();
      await expect(page.getByLabel("Street address")).toHaveValue("34/10-12 Sample Street");
      await expect(page.getByLabel("Property type")).toHaveValue("Apartment");
      await expect(page.getByAltText("Selected cover")).toHaveAttribute("src", /property-exterior/);
      await expect(page.getByText("Floor plans (2)", { exact: true })).toBeVisible();
      await fits(page);
    });
  }
});

for (const saved of [true, false]) {
  test(`STR ${saved ? "saved" : "fresh"} address retains a changed cover through estimate and preview`, async ({ page }) => {
    const input = await openFinder(page, "str-journey", saved ? 390 : 320);
    const calls = page.getByTestId("mock-requests");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const street = saved ? "21 Sample Avenue" : "22A Sample Street";
    await input.fill(street + ", Manly NSW 2095");
    if (saved) {
      await button("Use saved property").click();
      await expect(calls).not.toContainText("/api/listings/lookup");
    } else {
      await page.getByRole("option", { name: /22A Sample Street/ }).click();
      await expect(page.getByLabel("Street address")).toHaveValue(street);
      await expect(page.getByLabel("Bedrooms", { exact: true })).toHaveCount(0);
      await expect(page.getByText("Floor plans (2)", { exact: true })).toBeVisible();
    }
    await expect(page.getByAltText("Selected cover")).toHaveAttribute("src", /property-exterior/);
    await page.getByText("Change photos", { exact: true }).click();
    await button("Make photo 2 the cover").click();
    await button("Done").click();
    await expect(page.getByAltText("Selected cover")).toHaveAttribute("src", /property-interior/);
    await fits(page);
    await button("Create appraisal").click();
    await expect(page.getByLabel("Guest capacity", { exact: true })).toBeVisible();
    await expect(calls).not.toContainText("/api/str/estimate");
    await expect(calls).toContainText("POST /api/str/appraisals");
    await page.getByRole("group", { name: "Property step actions" }).getByRole("button", { name: "Continue to review estimate" }).click();
    await page.getByRole("group", { name: "Estimate step actions" }).getByRole("button", { name: "Use this estimate" }).click();
    const cover = page.getByAltText("Current proposal cover photo");
    await expect(cover).toHaveAttribute("src", /property-interior/);
    await expect.poll(() => cover.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect((await calls.textContent())?.match(/POST \/api\/str\/estimate/g)).toHaveLength(1);
    await expect(calls).not.toContainText("/property-profile");
    await fits(page);
  });
}
