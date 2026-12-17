import { expect, test, type Page } from "@playwright/test";

async function openTeam(page: Page, screen = "team") {
  await page.goto(`/dev/branch-preview?screen=${screen}`);
  await page.getByRole("button", { name: "Start mock test session" }).click();
  await expect(page.getByRole("heading", { name: "Team", exact: true })).toBeVisible();
}

for (const width of [320, 390, 768, 1440]) {
  test(`Team invites keep access and proposal profiles independent at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await openTeam(page);
    const team = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Team", exact: true }) })
      .first();
    expect(await team.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const trigger = page.getByRole("button", { name: "Invite teammate" });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("radio", { name: /Member/ }).first()).toBeChecked();
    await expect(dialog.getByRole("radio")).toHaveCount(2);
    await dialog.getByLabel("Work email").fill("morgan@example.org");
    const link = dialog.getByRole("checkbox", { name: /Morgan Reed/ });
    await expect(link).not.toBeChecked();
    await link.check();
    await expect(link).toBeChecked();
    await link.uncheck();
    await expect(link).not.toBeChecked();
    await link.check();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await dialog.getByRole("button", { name: "Send invitation" }).click();
    await expect(dialog).toHaveCount(0);
    const row = page.getByRole("listitem").filter({ hasText: "morgan@example.org" });
    await expect(row).toContainText("Member");
    await expect(row).toContainText("Morgan Reed");
    await expect(row).toContainText("Pending");
    await row.getByRole("button").click();
    await dialog.getByRole("button", { name: "Cancel invitation" }).click();
    await dialog.getByRole("button", { name: "Cancel invitation" }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: "Compare roles" }).click();
    await expect(dialog).toContainText("appoint");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });
}

test("An Admin can manage Members and can only view another Owner", async ({ page }) => {
  await openTeam(page, "team-admin");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "View Alex Rivera" }).click();
  await expect(dialog).toContainText("Only an Owner");
  await expect(dialog.getByRole("button", { name: "Remove access" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Invite teammate" }).click();
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await dialog.getByLabel("Work email").fill("office@example.org");
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "office@example.org" })).toContainText(
    "None",
  );
  await page.getByRole("button", { name: "Manage Sam Chen" }).click();
  await expect(dialog.getByRole("button", { name: "Make Admin" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Remove access" }).click();
  await expect(dialog).toContainText("keeps their work");
  await dialog.getByRole("button", { name: "Remove access" }).click();
  await expect(page.getByRole("button", { name: "Manage Sam Chen" })).toHaveCount(0);
});

test("Members see their access without the private staff roster", async ({ page }) => {
  await openTeam(page, "team-member");
  await expect(page.getByRole("heading", { name: "My access" })).toBeVisible();
  await expect(page.getByText("sam@example.org")).toBeVisible();
  await expect(page.getByText("alex@example.org")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Invite teammate" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Agent profiles" })).toHaveAttribute(
    "href",
    "/settings/agents",
  );
});

test("Owner filters, resends, handles duplicates and sees password confirmation", async ({ page }) => {
  await openTeam(page);
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Manage Taylor Park" }).click();
  await dialog.getByRole("button", { name: "Add as co-owner" }).click();
  await expect(dialog.getByLabel("Confirm your password")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Filter by status").selectOption("expired");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Manage george@example.org" }).click();
  await dialog.getByRole("button", { name: "Send new invitation" }).click();
  await dialog.getByRole("button", { name: "Send new invitation" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "george@example.org" })).toContainText(
    "Pending",
  );
  await page.getByRole("searchbox", { name: "Search team" }).fill("Taylor");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Invite teammate" }).click();
  await dialog.getByLabel("Work email").fill("taylor@example.org");
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already has access");
});

test("Starting from a profile still requires a deliberate invitation", async ({ page }) => {
  await page.goto("/dev/branch-preview?screen=team-profile");
  await page.getByRole("button", { name: "Start mock test session" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Work email")).toHaveValue("morgan@example.org");
  await expect(dialog.getByRole("combobox")).toHaveValue("morgan");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByTestId("mock-requests")).toHaveText("");
  await page.getByRole("button", { name: "Invite teammate" }).click();
  await expect(dialog.getByLabel("Work email")).toHaveValue("");
});

test("A solo Owner can link their own profile without granting access", async ({ page }) => {
  await openTeam(page, "team-solo");
  await expect(page.getByRole("heading", { name: "Only you have access" })).toBeVisible();
  await page.getByRole("button", { name: "Manage Alex Rivera" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Remove access" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Link agent profile" }).click();
  await dialog.getByRole("combobox").selectOption("morgan");
  await dialog.getByRole("button", { name: "Save profile link" }).click();
  await expect(page.getByRole("listitem")).toContainText("Morgan Reed");
  await expect(page.getByTestId("mock-requests")).not.toContainText("invitations");
});
