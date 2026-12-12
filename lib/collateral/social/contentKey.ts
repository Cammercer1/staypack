import type { SocialPostsDocumentJson } from "../templates/types";

/** Format selection and export metadata do not make the artwork dirty. */
export function socialPostContentKey(document: SocialPostsDocumentJson) {
  return JSON.stringify(
    {
      campaign: document.campaign,
      agent: document.agent,
      listing: document.listing,
      variants: document.variants,
    },
    (_, value) => {
      // jsonb can reorder object keys when a design is saved. Keep the revision
      // stable across reads, preserving the order of photos within arrays.
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return Object.fromEntries(
          Object.entries(value).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        );
      }
      return value;
    },
  );
}
