import { optimizeOnMainThread } from "@/lib/reports/imageOptimizer";
import { isImageUpload } from "@/lib/storage/uploadPolicy";
import { proposalFetch } from "./proposalFetch";

/** Each authenticated upload appends to the listing's library. Keep writes
 * sequential and preserve successful files if a later upload fails. */
export async function uploadProposalPhotos(reportId: string, files: File[]) {
  const urls: string[] = [];
  for (const original of files) {
    try {
      if (!isImageUpload(original.type, original.size)) {
        throw new Error("Choose a JPG, PNG, WebP or AVIF photo up to 20 MB.");
      }
      const { file, width, height } = await optimizeOnMainThread(original);
      if (!width || !height) throw new Error("This image could not be opened. Try a different photo.");
      const body = new FormData();
      body.set("report_id", reportId);
      body.set("file", file, "photo." + file.type.slice(6));
      const result = await proposalFetch<{ url: string }>("/api/reports/upload-asset", { method: "POST", body });
      if (!result.url) throw new Error("Upload could not be confirmed. Check the property library.");
      urls.push(result.url);
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : "Unable to upload this photo.";
      return { urls, error: `Photo ${urls.length + 1} of ${files.length} failed. ${error}` };
    }
  }
  return { urls };
}
