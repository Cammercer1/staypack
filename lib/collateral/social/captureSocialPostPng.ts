import {
  buildCollateralExportImageProxyUrl,
  shouldProxyImageForExport,
} from "./exportImageProxy";
import { getSocialPostDesignSize, type SocialPostVariantId } from "./formats";
import { validateSocialPostPngBytes } from "./validateExportPng";
import { photoShade } from "./artDirection";

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function within<T>(task: Promise<T>, ms: number, message: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function waitForSocialPostExportCanvas(
  getRoot: () => HTMLElement | null,
  timeoutMs = 15_000,
) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const root = getRoot()?.querySelector<HTMLElement>("[data-social-canvas]");
    if (root) return root;
    await delay(40);
  }
  throw new Error("Could not open the artwork. Please try again.");
}

type Context = CanvasRenderingContext2D;

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx)
    throw new Error(
      "The browser could not prepare an image. Close other tabs and try again.",
    );
  return ctx;
}

async function decodeAsset(src: string, label: string) {
  const controller = new AbortController();
  let url: string | undefined;
  try {
    const response = await within(
      fetch(
        shouldProxyImageForExport(src)
          ? buildCollateralExportImageProxyUrl(src)
          : src,
        { signal: controller.signal },
      ),
      15_000,
      label,
    );
    if (!response.ok) throw new Error(label);
    const image = new Image();
    const blob = await within(response.blob(), 15_000, label);
    url = URL.createObjectURL(blob);
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(label));
    });
    image.src = url;
    await within(loaded, 8_000, label);
    // WebKit does not support decode() for vector images.
    if (!blob.type.startsWith("image/svg"))
      await within(image.decode(), 8_000, label);
    if (!image.naturalWidth || !image.naturalHeight) throw new Error(label);
    return image;
  } catch {
    throw new Error(
      `Could not load ${label}. Check the image or choose another one.`,
    );
  } finally {
    controller.abort();
    if (url) URL.revokeObjectURL(url);
  }
}

function font(style: CSSStyleDeclaration) {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

function drawText(
  ctx: Context,
  text: Text,
  origin: DOMRect,
  style: CSSStyleDeclaration,
) {
  // Use the browser's actual wrap points and alignment, even for long unit addresses.
  const range = document.createRange();
  ctx.font = font(style);
  ctx.letterSpacing =
    style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = style.color;
  if (style.textShadow !== "none" || style.filter.includes("drop-shadow")) {
    ctx.shadowColor = "rgba(0,0,0,.45)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
  }
  const metrics = ctx.measureText("Hg");
  const baseline =
    ((metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent) -
      (metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent)) /
    2;
  let line = "";
  let first: DOMRect | undefined;
  let left = Infinity;
  const paint = () => {
    if (!first || !line.trim()) return;
    ctx.fillText(
      line.trim(),
      left - origin.left,
      first.top - origin.top + first.height / 2 + baseline,
    );
  };
  let offset = 0;
  for (const char of text.data) {
    range.setStart(text, offset);
    offset += char.length;
    range.setEnd(text, offset);
    const rect = range.getBoundingClientRect();
    if (!rect.width) continue;
    if (first && Math.abs(first.top - rect.top) > 1) {
      paint();
      line = "";
      first = undefined;
      left = Infinity;
    }
    first ??= rect;
    left = Math.min(left, rect.left);
    line += char;
  }
  paint();
}

export function imagePlacement(
  source: { width: number; height: number },
  width: number,
  height: number,
  position: string,
  contain: boolean,
) {
  const scale = (contain ? Math.min : Math.max)(
    width / source.width,
    height / source.height,
  );
  const [x, y] = position
    .split(" ")
    .map((value) => Number.parseFloat(value) / 100);
  const w = source.width * scale,
    h = source.height * scale;
  return { x: (width - w) * x, y: (height - h) * y, w, h };
}

function drawAsset(
  ctx: Context,
  el: HTMLElement,
  image: HTMLImageElement,
  style: CSSStyleDeclaration,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const tile = surface(width, height);
  const logo = el.hasAttribute("data-logo-tone");
  const pos = imagePlacement(
    { width: image.naturalWidth, height: image.naturalHeight },
    tile.canvas.width,
    tile.canvas.height,
    el.dataset.logoPosition ?? style.objectPosition,
    logo || style.objectFit === "contain",
  );
  tile.drawImage(image, pos.x, pos.y, pos.w, pos.h);
  const tone = el.dataset.logoTone;
  if (tone && tone !== "original") {
    tile.globalCompositeOperation = "source-in";
    tile.fillStyle = tone;
    tile.fillRect(0, 0, tile.canvas.width, tile.canvas.height);
  }
  ctx.drawImage(tile.canvas, Math.round(x), Math.round(y));
  if (el.hasAttribute("data-social-photo")) {
    // Verify the transfer before adding labels, gradients or other overlays. A
    // dark photograph is valid when the decoded source contains those pixels.
    let visible = false;
    for (const [u, v] of [
      [0.5, 0.5],
      [0.25, 0.25],
      [0.75, 0.25],
      [0.25, 0.75],
      [0.75, 0.75],
    ]) {
      const cx = Math.floor(width * u);
      const cy = Math.floor(height * v);
      const source = tile.getImageData(cx, cy, 1, 1).data;
      if (!source[3]) continue;
      visible = true;
      const output = ctx.getImageData(
        Math.round(x) + cx,
        Math.round(y) + cy,
        1,
        1,
      ).data;
      if (
        source[3] === 255 &&
        source.some((value, index) => Math.abs(value - output[index]) > 2)
      ) {
        visible = false;
        break;
      }
    }
    if (!visible) {
      throw new Error(
        "A property photo did not render. Check the crop or replace the photo.",
      );
    }
  }
  tile.canvas.width = 0;
}

// The social templates use a small set of ordered layers. Drawing decoded
// pixels directly avoids WebKit's missing images in SVG foreignObject captures.
async function render(root: HTMLElement, width: number, height: number) {
  const assets = new Map<HTMLElement, HTMLImageElement>();
  const sources = new Map<string, Promise<HTMLImageElement>>();
  const photos = root.querySelectorAll("[data-social-photo]");
  if (!photos.length)
    throw new Error("Choose a property photo before downloading.");
  const ready = Array.from(
    root.querySelectorAll<HTMLElement>("img, [data-logo-src]"),
    async (el) => {
      const url = el.dataset.logoSrc || (el as HTMLImageElement).src;
      const index = Array.from(photos).indexOf(el);
      const label =
        index >= 0
          ? `property photo ${index + 1}`
          : el.hasAttribute("data-logo-tone")
            ? "the agency logo"
            : "the agent photo";
      const result = sources.get(url) ?? decodeAsset(url, label);
      sources.set(url, result);
      assets.set(el, await result);
    },
  );
  const fonts = Array.from(root.querySelectorAll<HTMLElement>("*")).filter(
    (el) => el.childElementCount === 0 && el.textContent?.trim(),
  );
  const fontError =
    "The agency font could not load. Check your branding and try again.";
  const loadFonts = Promise.all(
    fonts.map(async (el) => {
      // Loading the whole list also requests unused local fallback faces
      // generated by next/font. They can fail even when the primary loaded.
      const family = font(getComputedStyle(el)).split(",")[0];
      const faces = await document.fonts.load(family, el.textContent || "");
      if (/Agency(Heading|Body)Font/.test(family) && !faces.length)
        throw new Error(fontError);
    }),
  ).catch(() => {
    throw new Error(fontError);
  });
  await Promise.all([...ready, within(loadFonts, 10_000, fontError)]);
  const origin = root.getBoundingClientRect();
  const band = root.querySelector<HTMLElement>("[data-brand-band]");
  if (band) {
    // Flex centring can move copy into the logo or Story margins before the
    // outer box starts scrolling. Check the actual content area as well.
    const rect = band.getBoundingClientRect();
    const style = getComputedStyle(band);
    const top = rect.top + parseFloat(style.paddingTop);
    const bottom = rect.bottom - parseFloat(style.paddingBottom);
    const first = band.firstElementChild?.getBoundingClientRect();
    const last = band.lastElementChild?.getBoundingClientRect();
    if (
      !first ||
      !last ||
      first.top < top - 1 ||
      last.bottom > bottom + 1 ||
      band.scrollWidth > band.clientWidth + 1 ||
      (band.previousElementSibling?.clientHeight ?? 0) < height * 0.25
    ) {
      throw new Error(
        "Too much text for this size. Shorten the headline or supporting line in Wording, or hide optional details.",
      );
    }
  }
  const ctx = surface(width, height);
  try {
    const paint = (el: HTMLElement) => {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return;
      const rect = el.getBoundingClientRect();
      const x = rect.left - origin.left,
        y = rect.top - origin.top;
      const w = rect.width,
        h = rect.height;
      if (!w || !h) return;
      ctx.save();
      ctx.globalAlpha *= Number(style.opacity);
      const radius = Math.min(
        parseFloat(style.borderTopLeftRadius) || 0,
        w / 2,
        h / 2,
      );
      if (radius || style.overflowX === "hidden") {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.clip();
      }
      const asset = assets.get(el);
      if (asset) {
        drawAsset(ctx, el, asset, style, x, y, w, h);
      } else {
        if (el.dataset.photoShade) {
          const gradient = ctx.createLinearGradient(x, y, x, y + h);
          const stops = photoShade(
            el.dataset.photoShade,
            el.hasAttribute("data-editorial"),
          );
          for (const { offset, colour } of stops)
            gradient.addColorStop(offset, colour);
          ctx.fillStyle = gradient;
        } else if (el.dataset.scrim) {
          const top = el.dataset.scrim === "top";
          const gradient = ctx.createLinearGradient(
            x,
            top ? y : y + h,
            x,
            top ? y + h : y,
          );
          gradient.addColorStop(0, "rgba(0,0,0,.72)");
          gradient.addColorStop(0.55, "rgba(0,0,0,.35)");
          gradient.addColorStop(1, "transparent");
          ctx.fillStyle = gradient;
        } else ctx.fillStyle = style.backgroundColor;
        ctx.fillRect(x, y, w, h);
        for (const child of el.childNodes) {
          if (child instanceof HTMLElement) paint(child);
          if (child instanceof Text && child.data.trim())
            drawText(ctx, child, origin, style);
        }
      }
      ctx.restore();
    };
    paint(root);
    const blob = await new Promise<Blob>((resolve, reject) =>
      ctx.canvas.toBlob(
        (b) =>
          b ? resolve(b) : reject(new Error("Could not encode the PNG.")),
        "image/png",
      ),
    );
    validateSocialPostPngBytes(blob.size);
    return blob;
  } finally {
    ctx.canvas.width = 0;
  }
}

export async function captureSocialPostPng(
  root: HTMLElement,
  variant: SocialPostVariantId,
) {
  const { width, height } = getSocialPostDesignSize(variant);
  try {
    return await render(root, width, height);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("did not render"))
      throw error;
    return render(root, width, height);
  }
}
