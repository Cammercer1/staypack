import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";

// Exercise the actual image encoder and first browser download in an isolated,
// synthetic editor. No remote photos, provider calls or user account required.
async function openEditor(page: Page) {
  const origin = new URL(
    process.env.STAGING_BASE_URL ?? "http://localhost:3000",
  ).origin;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.pathname.startsWith("/api/") ||
      (url.origin !== origin && url.protocol !== "blob:")
      ? route.abort()
      : route.continue();
  });
  await page.goto("/dev/social-posts");
  await page.getByRole("button", { name: "Open sample editor" }).click();
  await expect(page.locator("[data-social-canvas]")).toBeVisible();
}

async function download(page: Page, name: string) {
  const next = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  return readFile(await (await next).path());
}

async function inspect(page: Page, bytes: Uint8Array) {
  return page.evaluate(
    async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0, 64, 64);
      // All three sample photos have visible detail here, above the caption.
      const region = ctx.getImageData(40, 12, 18, 12).data;
      const reds = Array.from(region).filter((_, i) => i % 4 === 0);
      return {
        size: [image.naturalWidth, image.naturalHeight],
        range: Math.max(...reds) - Math.min(...reds),
      };
    },
    "data:image/png;base64," + Buffer.from(bytes).toString("base64"),
  );
}

test("first phone download contains the listing photo, including after a swap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  await expect(page.locator("[data-social-canvas]")).toBeInViewport({
    ratio: 0.99,
  });
  const first = await download(page, "Save image");
  expect((await inspect(page, first)).range).toBeGreaterThan(20);
  await page.getByRole("tab", { name: "Photos" }).click();
  await page.getByRole("button", { name: "Use listing photo 2" }).click();
  const second = await download(page, "Save image");
  expect(first.equals(second)).toBe(false);
  expect((await inspect(page, second)).range).toBeGreaterThan(20);
});

test("designs change the artwork across sizes without altering a custom caption or crop", async ({
  page,
}) => {
  await openEditor(page);
  const canvas = page.locator("[data-social-canvas]");
  const photo = canvas.locator("[data-social-photo]").first();
  await expect(canvas).toHaveAttribute("data-design", "cover");
  await page.getByRole("tab", { name: "Photos" }).click();
  await page.getByRole("button", { name: "Use listing photo 2" }).click();
  const src = await photo.getAttribute("src");
  await page.getByText("Adjust crop", { exact: true }).click();
  await page.getByRole("slider", { name: /Horizontal/ }).press("End");
  await expect(photo).toHaveCSS("object-position", "100% 50%");
  await page.getByRole("tab", { name: "Post", exact: true }).click();
  const caption = page.locator("#social-caption");
  await caption.fill("Meet the team at the property.");
  for (const name of ["Panel", "Gallery", "Editorial"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(canvas).toHaveAttribute("data-design", name.toLowerCase());
    await expect(photo).toHaveAttribute("src", src!);
    await expect(photo).toHaveCSS("object-position", "100% 50%");
    await expect(caption).toHaveValue("Meet the team at the property.");
  }
  await page.getByRole("button", { name: "Undo last edit" }).click();
  await expect(canvas).toHaveAttribute("data-design", "gallery");
  const gallery = await download(page, "Save image");
  await page.getByRole("button", { name: "Editorial", exact: true }).click();
  const editorial = await download(page, "Save image");
  expect(gallery.equals(editorial)).toBe(false);
  expect((await inspect(page, editorial)).range).toBeGreaterThan(20);
  await page.getByRole("button", { name: "Review sizes" }).click();
  await expect(
    page
      .getByRole("dialog")
      .locator('[data-social-canvas][data-design="editorial"]'),
  ).toHaveCount(3);
});

test("one inspection time reaches the caption, previews and first ZIP of three sizes", async ({
  page,
}) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Open home" }).click();
  await page.getByRole("button", { name: "Save image" }).click();
  await expect(page.locator("footer").getByRole("alert")).toContainText(
    "Enter the inspection date",
  );
  await page.getByLabel("Date", { exact: true }).fill("2099-08-17");
  await page.getByLabel("Starts").fill("11:30");
  await page.getByLabel("Ends").fill("12:15");
  await expect(page.locator("#social-caption")).toHaveValue(
    /11:30 am–12:15 pm/,
  );
  await page.getByRole("button", { name: "Review sizes" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog
      .locator("[data-social-canvas]")
      .filter({ hasText: "11:30 am–12:15 pm" }),
  ).toHaveCount(3);
  const files = unzipSync(await download(page, "Download 3 as ZIP"));
  const sizes: Record<string, number[]> = {
    "-square.png": [1080, 1080],
    "-wide.png": [1200, 630],
    "-story.png": [1080, 1920],
  };
  expect(Object.keys(files)).toHaveLength(3);
  for (const [suffix, expected] of Object.entries(sizes)) {
    const name = Object.keys(files).find((name) => name.endsWith(suffix));
    expect(name).toBeTruthy();
    const { size, range } = await inspect(page, files[name!]);
    expect(size).toEqual(expected);
    expect(range).toBeGreaterThan(20);
  }
});

test("retries one failed photo transfer, then blocks a persistent failure", async ({
  page,
}) => {
  await openEditor(page);
  // Simulate a browser returning a black tile from drawImage. Use the actual
  // encoder and real sample photo. Never treat arbitrary dark artwork as broken.
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage;
    let misses = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: Parameters<typeof original>
    ) {
      if (
        args[0] instanceof HTMLCanvasElement &&
        this.canvas.width === 1080 &&
        (misses === 0 || document.body.dataset.failPhoto === "always")
      ) {
        document.body.dataset.misses = String(++misses);
        this.fillStyle = "black";
        this.fillRect(0, 0, this.canvas.width, this.canvas.height);
        return;
      }
      Reflect.apply(original, this, args);
    } as typeof original;
  });
  let downloads = 0;
  page.on("download", () => downloads++);
  const image = await download(page, "Save image");
  expect((await inspect(page, image)).range).toBeGreaterThan(20);
  await expect(page.locator("body")).toHaveAttribute("data-misses", "1");
  await page.evaluate(() => {
    document.body.dataset.failPhoto = "always";
  });
  await page.getByRole("button", { name: "Save image" }).click();
  await expect(page.locator("footer").getByRole("alert")).toContainText(
    "photo did not render",
  );
  await expect(page.locator("body")).toHaveAttribute("data-misses", "3");
  expect(downloads).toBe(1);
});
