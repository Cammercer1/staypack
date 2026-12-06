import { expect, test } from "@playwright/test";

test("keeps appraisal columns aligned and row and activity links independent", async ({ page }) => {
  await page.setViewportSize({ width: 1274, height: 900 });
  await page.goto("/dev/branch-preview?screen=str-appraisals");
  await page.getByRole("button", { name: "Start mock test session" }).click();
  const list = page.getByRole("list", { name: "Appraisal list", exact: true });
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(5);
  const changed = rows.filter({ hasText: "Changes to share" });
  await expect(changed.getByText("Published", { exact: true })).toBeVisible();
  const activity = changed.getByRole("link", { name: /View client activity/ });
  await expect(activity).toHaveAttribute("href", "/appraisals/preview-appraisal-3/activity");
  await expect(activity).toContainText("0 opens");
  await expect(rows.filter({ hasText: "Draft" }).getByRole("link")).toHaveCount(1);

  await changed.getByRole("link", { name: /^Open / }).focus();
  await page.keyboard.press("Tab");
  await expect(activity).toBeFocused();

  for (const width of [1274, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await changed.scrollIntoViewIfNeeded();
    const layout = await rows.evaluateAll(items => items.map(row => {
      const status = row.querySelector(".du-badge")!;
      const time = row.querySelector("time")!;
      const action = row.querySelector("a[href$='/activity']");
      const x = (el: Element) => Math.round(el.getBoundingClientRect().left);
      return { status: x(status), time: x(time), action: action ? x(action) : null, overflow: row.scrollWidth > row.clientWidth };
    }));
    expect(new Set(layout.map(r => r.status)).size).toBe(1);
    expect(new Set(layout.map(r => r.time)).size).toBe(1);
    expect(new Set(layout.flatMap(r => r.action === null ? [] : [r.action])).size).toBe(1);
    expect(layout.every(r => !r.overflow)).toBe(true);
    // A bare part of the row opens the appraisal, even with a second link present.
    expect(await changed.evaluate(row => {
      const r = row.getBoundingClientRect();
      return document.elementFromPoint(r.left + 3, r.top + r.height / 2)?.closest("a")?.pathname;
    })).toBe("/short-term-rentals/appraisals/preview-appraisal-3");
    expect(await activity.evaluate(link => {
      const r = link.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("a") === link;
    })).toBe(true);
  }
});
