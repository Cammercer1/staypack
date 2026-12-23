import { afterEach, expect, it, vi } from "vitest";
import { optimizeOnMainThread } from "@/lib/reports/imageOptimizer";
import { uploadProposalPhotos } from "./uploadProposalPhotos";

vi.mock("@/lib/reports/imageOptimizer", () => ({ optimizeOnMainThread: vi.fn() }));

const photo = new File(["photo"], "front.jpg", { type: "image/jpeg" });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("keeps a successful photo and stops when a later upload fails", async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({ url: "/photos/one.jpg" }))
    .mockResolvedValueOnce(Response.json({ error: "Library full" }, { status: 400 }));
  vi.stubGlobal("fetch", send);
  vi.mocked(optimizeOnMainThread).mockResolvedValue({ file: photo, optimized: false, width: 800, height: 600 });
  const result = await uploadProposalPhotos("report-1", [photo, photo, photo]);
  expect(result).toEqual({ urls: ["/photos/one.jpg"], error: "Photo 2 of 3 failed. Library full" });
  expect(send).toHaveBeenCalledTimes(2);
  const [url, init] = send.mock.calls[0];
  expect(url).toBe("/api/reports/upload-asset");
  expect(init.method).toBe("POST");
  expect(init.body.get("report_id")).toBe("report-1");
  expect(init.body.get("file").type).toBe("image/jpeg");
});

it("rejects unsupported or unreadable files before starting a network request", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const invalid = new File(["x"], "document.pdf", { type: "application/pdf" });
  expect((await uploadProposalPhotos("report-1", [invalid])).error).toMatch(/Choose a JPG/);
  expect(optimizeOnMainThread).not.toHaveBeenCalled();
  vi.mocked(optimizeOnMainThread).mockResolvedValue({ file: photo, optimized: false, width: 0, height: 0 });
  expect((await uploadProposalPhotos("report-1", [photo])).error).toMatch(/could not be opened/);
  expect(send).not.toHaveBeenCalled();
});
