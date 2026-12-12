import { z } from "zod";

// Keep pilot metrics aggregate. Neither listing IDs nor free text leave the page.
export const socialActivity = z
  .object({
    action: z.enum([
      "offered",
      "started",
      "preview",
      "format",
      "download",
      "bundle",
      "caption",
      "share",
      "render_error",
      "sync_error",
      "synced",
    ]),
    source: z.enum(["brochure", "recent", "picker", "library", "editor"]),
    screen: z.enum(["compact", "large"]),
    format: z.enum(["square", "wide", "story"]).optional(),
    anotherProperty: z.boolean().optional(),
  })
  .strict();

type Activity = z.infer<typeof socialActivity>;

export function recordActivity(
  action: Activity["action"],
  source: Activity["source"],
  format?: Activity["format"],
  listing?: { id: string; agency_id: string },
) {
  if (
    typeof window === "undefined" ||
    window.location.pathname.startsWith("/dev/") ||
    !navigator.sendBeacon
  )
    return;
  const event: Activity = {
    action,
    source,
    format,
    screen: window.innerWidth < 768 ? "compact" : "large",
  };
  try {
    // Session-only comparison. Never send the stored key or the property.
    if (listing) {
      const key = "social:last:" + listing.agency_id;
      const last = sessionStorage.getItem(key);
      event.anotherProperty = Boolean(last && last !== listing.id);
      sessionStorage.setItem(key, listing.id);
    }
    navigator.sendBeacon(
      "/api/social/activity",
      new Blob([JSON.stringify(event)], { type: "application/json" }),
    );
  } catch {
    // Privacy settings or a full beacon queue must never interrupt a download.
  }
}
