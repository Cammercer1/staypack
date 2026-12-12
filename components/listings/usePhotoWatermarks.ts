"use client";

import { useEffect, useState } from "react";
import { buildCollateralExportImageProxyUrl, shouldProxyImageForExport } from "@/lib/collateral/social/exportImageProxy";
import { MAX_LANDING_IMAGES } from "@/lib/listings/collateralImageLimits";
import { detectWatermarks, samplePhoto, SAMPLE_HEIGHT, SAMPLE_WIDTH, type PhotoSample, type Watermark } from "@/lib/listings/photoWatermarks";

export type PhotoReview = {
  marks: Map<string, Watermark>;
  scanning: boolean;
  unchecked: number;
};

const limit = 2 * MAX_LANDING_IMAGES;
const cache = new Map<string, { sample: PhotoSample; expires: number }>();

async function readSample(url: string, signal: AbortSignal) {
  const cached = cache.get(url);
  if (cached && cached.expires > Date.now()) return cached.sample;
  let image: ImageBitmap | undefined;
  try {
    const src = shouldProxyImageForExport(url) ? buildCollateralExportImageProxyUrl(url) : url;
    const response = await fetch(src, { signal, priority: "low", mode: "same-origin" });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) return;
    image = await createImageBitmap(await response.blob());
    if (signal.aborted || image.width < 240 || image.height < 160) return;
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_WIDTH;
    canvas.height = SAMPLE_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(image, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const sample = samplePhoto(ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data);
    // Keep only small edge masks in this tab between import and proposal review.
    if (cache.size >= limit) cache.delete(cache.keys().next().value!);
    cache.set(url, { sample, expires: Date.now() + 10 * 60_000 });
    return sample;
  } catch {
    // A broken photo or a blocked host must never block editing or saving.
    return;
  } finally {
    image?.close();
  }
}

const empty: PhotoReview = { marks: new Map(), scanning: false, unchecked: 0 };

export function usePhotoWatermarks(photos: string[]): PhotoReview {
  const urls = [...new Set(photos.filter(Boolean))];
  const key = urls.length >= 3 ? JSON.stringify(urls.slice(0, limit)) : "";
  const [review, setReview] = useState<PhotoReview & { key: string }>({ ...empty, key: "" });
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const pending: string[] = JSON.parse(key);
    const samples = new Map<string, PhotoSample>();
    const count = pending.length;
    async function next() {
      while (pending.length && !controller.signal.aborted) {
        const url = pending.shift()!;
        const sample = await readSample(url, controller.signal);
        if (sample) samples.set(url, sample);
      }
    }
    void Promise.all([next(), next(), next()]).then(() => {
      if (controller.signal.aborted) return;
      setReview({ key, scanning: false, marks: detectWatermarks(samples), unchecked: count - samples.size });
    });
    return () => controller.abort();
  }, [key]);
  if (!key) return empty;
  if (review.key !== key) return { ...empty, scanning: true };
  return { ...review, unchecked: review.unchecked + Math.max(0, urls.length - limit) };
}
