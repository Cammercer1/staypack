import { expect, test } from "@playwright/test";

test("traces an agreement click to its visit and handles a quiet older version on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dev/branch-preview?screen=proposal-activity");
  await page.getByRole("button", { name: "Start mock test session" }).click();
  const activity = page.getByRole("region", { name: "Proposal activity", exact: true });
  const history = activity.getByRole("region", { name: "Visit history" });
  await expect(history.getByText("Visits 1–5 of 8")).toBeVisible();
  await activity.getByRole("button", { name: "Pages & clicks" }).click();
  await activity.getByRole("button", { name: /Review management agreement/ }).click();
  await expect(history.getByRole("button", { name: "Clear", exact: true })).toBeVisible();
  await expect(history.locator("details")).toHaveCount(1);
  await expect(history.getByText("Viewed “Rental appraisal”", { exact: true })).toBeVisible();
  await history.getByRole("button", { name: "Clear", exact: true }).click();
  await history.getByRole("button", { name: "Older" }).click();
  await expect(history.getByText("Visits 6–8 of 8")).toBeVisible();
  await activity.getByLabel("Published version").selectOption({ index: 2 });
  await activity.getByLabel("Activity period").selectOption("7");
  await expect(activity.getByRole("heading", { name: "No visits in this selection" })).toBeVisible();
  await activity.getByRole("button", { name: "Clear filters" }).click();
  await expect(history.getByText("Visits 1–5 of 8")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("shows the first visit inside the sharing step without a repeated dashboard", async ({ page }) => {
  await page.goto("/dev/branch-preview?screen=proposal-first-visit");
  await page.getByRole("button", { name: "Start mock test session" }).click();
  await page.getByRole("tab", { name: "Client activity", exact: true }).click();
  const activity = page.getByRole("region", { name: "Proposal activity", exact: true });
  await expect(activity.getByRole("heading", { name: "Opened the proposal on “Your property”" })).toBeVisible();
  await expect(activity.getByText("1 visit", { exact: true })).toBeVisible();
  await expect(activity.getByRole("heading", { name: "Most viewed pages" })).toHaveCount(0);
  await expect(activity.getByText("No link or file clicks recorded.")).toBeVisible();
  for (const width of [1208, 390]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await activity.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      const heading = element.querySelector("h2")!.getBoundingClientRect();
      return heading.left - bounds.left >= 16 && bounds.right <= window.innerWidth;
    })).toBe(true);
  }
});
