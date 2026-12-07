import { expect, test } from "@playwright/test";

for (const width of [320, 768, 1440]) {
  test(`agency settings preserve drafts and save each section independently at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/dev/branch-preview?screen=agency-settings");
    await page.getByRole("button", { name: "Start mock test session" }).click();

    const profile = page.getByRole("tab", { name: /Agency profile/ });
    const defaults = page.getByRole("tab", { name: /Estimate defaults/ });
    const agencyName = page.getByLabel("Agency name", { exact: true });
    await agencyName.fill("North Cove Property");
    await expect(page.getByRole("complementary", { name: "Contact card preview" })).toContainText("North Cove Property");

    await defaults.click();
    await expect(page).toHaveURL(/#str-management-presets$/);
    await page.getByRole("button", { name: "Add uplift preset" }).click();
    await page.getByRole("spinbutton", { name: "Management uplift (%)" }).fill("18");
    await page.getByRole("button", { name: "Save management defaults" }).click();
    await expect(page.getByRole("form", { name: "Management estimate defaults" }).getByRole("status")).toContainText("Defaults saved");
    await expect(profile).toHaveAccessibleName(/unsaved changes/);

    await profile.click();
    await expect(agencyName).toHaveValue("North Cove Property");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("form", { name: "Agency profile" }).getByRole("status")).toContainText("Profile up to date");
    await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
