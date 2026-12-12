import type {
  SocialCampaign,
  SocialPostsDocumentJson,
} from "../templates/types";
import { formatListingFeaturesLine } from "./listingFeatures";
import {
  getLayersForVariant,
  syncSharedContentAcrossVariants,
} from "./variantLayers";

export const occasions = {
  listing: "Just listed",
  lease: "For lease",
  open: "Open home",
  classic: "Classic",
} as const;

export function hasCampaign(doc: SocialPostsDocumentJson) {
  return !!doc.campaign && doc.campaign.kind !== "classic";
}

export function localDay(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

export function inspectionError(post?: SocialCampaign, today = localDay()) {
  if (post?.kind !== "open") return "";
  if (!post.date || !post.start || !post.end)
    return "Enter the inspection date, start and finish times.";
  if (post.date < today) return "Choose a current or future inspection date.";
  if (post.end <= post.start) return "Finish time must be after start time.";
  return "";
}

function clock(time: string) {
  const [hour, minute] = time.split(":");
  return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? "am" : "pm"}`;
}

export function inspectionLine(post: SocialCampaign, full = false) {
  if (
    post.kind !== "open" ||
    !post.date ||
    !post.start ||
    !post.end ||
    post.end <= post.start
  )
    return "";
  // Calendar date and wall time belong to the property, not the viewer's timezone.
  const date = new Date(post.date + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return "";
  const length = full ? "long" : "short";
  const day = date.toLocaleDateString("en-AU", {
    weekday: length,
    day: "numeric",
    month: length,
    timeZone: "UTC",
  });
  const start = clock(post.start),
    end = clock(post.end);
  const from = start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start;
  return `${day} · ${from}–${end}`;
}

export function suggestedCaption(doc: SocialPostsDocumentJson) {
  const kind = doc.campaign?.kind ?? "classic";
  const layers = getLayersForVariant(doc, doc.active_variant_id);
  const when = doc.campaign && inspectionLine(doc.campaign, true);
  const label = kind === "classic" ? "" : occasions[kind];
  const intro = [label, layers.title.enabled && layers.title.text.trim()]
    .filter(Boolean)
    .join(" — ");
  const facts =
    layers.features.enabled &&
    formatListingFeaturesLine(doc.listing, layers.features);
  const agent = layers.agent.enabled ? doc.agent : null;
  const contact = agent?.name.trim()
    ? [`Contact ${agent.name.trim()}`, agent.phone.trim() || agent.email.trim()]
        .filter(Boolean)
        .join(" · ")
    : "Message us for more information.";
  return [
    intro,
    when,
    layers.subcopy.enabled && layers.subcopy.text.trim(),
    facts,
    contact,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function campaignError(doc: SocialPostsDocumentJson) {
  const event = inspectionError(doc.campaign);
  if (event) return event;
  if (
    hasCampaign(doc) &&
    (!doc.layers.title.enabled || !doc.layers.title.text.trim())
  )
    return "Add the address or headline in Wording.";
  if (
    doc.campaign?.caption !== undefined &&
    doc.campaign.captionSource !== suggestedCaption(doc)
  ) {
    return "The post changed. Review the edited caption in Post before sharing.";
  }
  return "";
}

export function changeOccasion(
  doc: SocialPostsDocumentJson,
  kind: SocialCampaign["kind"],
) {
  const next = {
    ...doc,
    campaign: { ...(doc.campaign ?? { design: "cover" as const }), kind },
  };
  if (kind === "classic") return next;
  const current = getLayersForVariant(next, next.active_variant_id);
  const layers = {
    ...current,
    title: {
      ...current.title,
      enabled: true,
      text: current.title.text || doc.listing.address,
    },
  };
  return syncSharedContentAcrossVariants(next, layers);
}
