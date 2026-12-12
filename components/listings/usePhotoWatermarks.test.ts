// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePhotoWatermarks } from "./usePhotoWatermarks";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("uses the authenticated proxy, bounds concurrent checks, and releases pending images on a property change", async () => {
  const load = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(() => new Promise(() => {}));
  vi.stubGlobal("fetch", load);
  const urls = ["https://example.com/a.jpg?x=3&y=2", "/b.jpg", "/c.jpg", "/d.jpg"];
  const { result, rerender } = renderHook(photos => usePhotoWatermarks(photos), { initialProps: urls });
  expect(result.current.scanning).toBe(true);
  expect(load.mock.calls.map(([url]) => url)).toEqual([`/api/collateral/export-image?url=${encodeURIComponent(urls[0])}`, "/b.jpg", "/c.jpg"]);
  rerender([...urls]);
  expect(load).toHaveBeenCalledTimes(3);
  rerender(["/only.jpg"]);
  expect(load.mock.calls.every(([, options]) => options.signal?.aborted)).toBe(true);
  expect(result.current.scanning).toBe(false);
  expect(result.current.marks.size).toBe(0);
});

it("skips duplicates and reports unavailable photos without blocking a new check", async () => {
  const load = vi.fn().mockRejectedValue(new Error("Photo unavailable"));
  vi.stubGlobal("fetch", load);
  const { result, rerender } = renderHook(photos => usePhotoWatermarks(photos), { initialProps: ["/1", "/2", "/1"] });
  expect(load).not.toHaveBeenCalled();
  rerender(["/1", "/2", "/1", "/3"]);
  await waitFor(() => expect(result.current.unchecked).toBe(3));
  expect(load).toHaveBeenCalledTimes(3);
  expect(result.current.marks.size).toBe(0);
  expect(result.current.scanning).toBe(false);
});
