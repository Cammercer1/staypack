import { describe, expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { buildSocialPostsDocument } from "../buildSocialPostsDocument";
import {
  campaignError,
  changeOccasion,
  inspectionError,
  inspectionLine,
  suggestedCaption,
} from "./campaign";
import { applyDocumentLayerUpdate, getLayersForVariant } from "./variantLayers";
import {
  patchVariantBackground,
  resolveBackgroundImageUrls,
} from "./backgroundLayout";
import { SOCIAL_POST_VARIANT_IDS } from "./formats";
import { socialSavePayload } from "./savePayload";
import { updateSocialPostsDocumentSchema } from "@/lib/validation/schemas";
import { socialPostContentKey } from "./contentKey";
import { resolveCollateralGalleryUrls } from "@/lib/listings/collateralImages";
import { imagePlacement } from "./captureSocialPostPng";
import { artworkInk } from "@/lib/branding/contrast";
import { artworkAddress, socialDesigns } from "./artDirection";

const base = createLintRegressionFixtures();
const images = Array.from(
  { length: 6 },
  (_, i) => "https://test.invalid/house-" + i + ".jpg",
);
const listing = {
  ...base.listing,
  property_address: "1 Test Street",
  display_price: "PRIVATE",
  selected_image_urls: images,
  hero_image_url: images[4],
  uploaded_image_urls: images,
  scraped_listing_json: null,
};
const design = buildSocialPostsDocument({ ...base, listing });
const event = {
  kind: "open",
  date: "2099-03-03",
  start: "11:30",
  end: "12:00",
} as const;

describe("ready-made posts", () => {
  it("only separates a suburb already present in the original address", () => {
    const address = "2/6 Twenty First Avenue, Palm Beach";
    const place = { address, suburb: "Palm Beach" };
    expect(artworkAddress(address, place)).toEqual({
      headline: "Palm Beach",
      street: "2/6 Twenty First Avenue",
    });
    expect(artworkAddress(address, { address, suburb: "" })).toEqual(
      artworkAddress(address, place),
    );
    const extended = "Unit 1, 4–6 Marine Parade, Palm Beach QLD 4221";
    expect(artworkAddress(extended, { ...place, address: extended })).toEqual({
      headline: "Palm Beach QLD 4221",
      street: "Unit 1, 4–6 Marine Parade",
    });
    const custom = "3 levels, one unforgettable view";
    expect(artworkAddress(custom, place)).toEqual({
      headline: custom,
      street: "",
    });
    expect(
      artworkAddress("12 Main Street", { ...place, address: "12 Main Street" }),
    ).toEqual({ headline: "12 Main Street", street: "" });
  });

  it("keeps photo choices and captions intact when changing artwork", () => {
    for (const style of socialDesigns) {
      const next = {
        ...design,
        campaign: { ...design.campaign!, design: style },
      };
      const saved = updateSocialPostsDocumentSchema.parse(
        socialSavePayload(next, design),
      );
      expect(saved.campaign?.design).toBe(style);
      expect(suggestedCaption(next)).toEqual(suggestedCaption(design));
      expect(saved.layers).toBeUndefined();
      expect(changeOccasion(next, "open").campaign?.design).toBe(style);
      expect(socialPostContentKey(next) === socialPostContentKey(design)).toBe(
        style === "cover",
      );
      for (const id of SOCIAL_POST_VARIANT_IDS) {
        expect(saved.variants?.[id]?.background_image_urls).toEqual(
          design.variants[id].background_image_urls,
        );
      }
    }
    expect(
      updateSocialPostsDocumentSchema.safeParse({
        campaign: { kind: "listing", design: "unrecognised" },
      }).success,
    ).toBe(false);
  });

  it("starts with a listing or lease and never guesses an inspection time, price or contact", () => {
    expect(design.campaign).toEqual({ kind: "listing", design: "cover" });
    expect(suggestedCaption(design)).toEqual(
      "Just listed — 1 Test Street\n\nMessage us for more information.",
    );
    const lease = buildSocialPostsDocument({
      ...base,
      listing: { ...listing, listing_purpose: "lease" },
    });
    expect(suggestedCaption(lease)).toMatch(/^For lease/);
    expect(inspectionLine(changeOccasion(lease, "open").campaign!)).toBe("");
  });
  it("keeps local calendar dates and distinguishes am and pm", () => {
    const post = { ...event, date: "2030-08-17" };
    expect(inspectionLine(post, true)).toMatch(
      /Saturday,? 17 August · 11:30 am–12:00 pm/,
    );
    expect(inspectionLine({ ...post, start: "00:00", end: "00:45" })).toContain(
      "12:00–12:45 am",
    );
    expect(inspectionLine({ ...post, start: "12:00", end: "13:15" })).toContain(
      "12:00–1:15 pm",
    );
  });
  it("permits unfinished drafts but prevents incomplete, past or reversed events being shared", () => {
    expect(inspectionError({ kind: "open" })).toMatch(/Enter/);
    expect(inspectionError(event, "2100-01-01")).toMatch(/future/);
    expect(inspectionError({ ...event, end: event.start })).toMatch(/after/);
    expect(inspectionError(event, event.date)).toBe("");
    expect(
      updateSocialPostsDocumentSchema.safeParse({
        campaign: { kind: "open", start: "" },
      }).success,
    ).toBe(true);
    for (const key of [
      { start: "24:30" },
      { date: "2030-02-30" },
      { caption: "a".repeat(2201) },
    ]) {
      expect(
        updateSocialPostsDocumentSchema.safeParse({
          campaign: { ...event, ...key },
        }).success,
      ).toBe(false);
    }
  });
  it("synchronises enabled fields while preserving each photo and excluding disabled contact details", () => {
    const doc = {
      ...design,
      campaign: event,
      agent: { ...design.agent, name: "Ava", phone: "123" },
    };
    const edited = applyDocumentLayerUpdate(doc, {
      agent: { ...doc.layers.agent, enabled: true },
      subcopy: {
        ...doc.layers.subcopy,
        enabled: true,
        text: "Meet in the lobby",
      },
    });
    for (const id of SOCIAL_POST_VARIANT_IDS) {
      const layers = getLayersForVariant(edited, id);
      expect(layers.agent.enabled).toBe(true);
      expect(layers.subcopy).toMatchObject({
        enabled: true,
        text: "Meet in the lobby",
      });
      expect(edited.variants[id].background_image_url).toBe(
        doc.variants[id].background_image_url,
      );
    }
    expect(suggestedCaption(edited)).toContain("Ava · 123");
    expect(suggestedCaption(doc)).not.toContain("Ava");
    expect(
      updateSocialPostsDocumentSchema.safeParse(
        socialSavePayload(edited, design),
      ).success,
    ).toBe(true);
  });
  it("protects an edited caption when the event changes", () => {
    const doc = { ...design, campaign: event };
    const edited = {
      ...doc,
      campaign: {
        ...event,
        caption: "Custom",
        captionSource: suggestedCaption(doc),
      },
    };
    expect(campaignError(edited)).toBe("");
    const moved = {
      ...edited,
      campaign: { ...edited.campaign, start: "11:00" },
    };
    expect(campaignError(moved)).toMatch(/caption/);
    expect(moved.campaign.caption).toBe("Custom");
  });
  it("preserves independent visibility in both legacy and explicitly selected Classic designs", () => {
    for (const doc of [
      { ...design, campaign: undefined },
      changeOccasion(design, "classic"),
    ]) {
      const updated = applyDocumentLayerUpdate(doc, {
        agent: { ...doc.layers.agent, enabled: true },
      });
      expect(getLayersForVariant(updated, "square").agent.enabled).toBe(true);
      expect(getLayersForVariant(updated, "story").agent.enabled).toBe(false);
      const converted = changeOccasion(updated, "open");
      expect(getLayersForVariant(converted, "story").agent.enabled).toBe(true);
      expect(getLayersForVariant(updated, "story").agent.enabled).toBe(false);
    }
  });
  it("compares nested values independently of jsonb key order and selected size", () => {
    const key = socialPostContentKey(design);
    expect(
      socialPostContentKey({
        ...design,
        active_variant_id: "story",
        agent: {
          phone: design.agent.phone,
          ...Object.fromEntries(Object.entries(design.agent).reverse()),
        } as typeof design.agent,
      }),
    ).toBe(key);
    expect(socialPostContentKey({ ...design, campaign: event })).not.toBe(key);
  });
  it("uses readable ink on light and dark agency colours", () => {
    expect(artworkInk("#072421")).toBe("#ffffff");
    expect(artworkInk("#ffffcc")).not.toBe("#ffffff");
  });
});

describe("social photography", () => {
  it("respects the selected fifth cover and makes all six photos available", () => {
    expect(design.variants.square.background_image_url).toBe(images[4]);
    expect(resolveCollateralGalleryUrls(listing, "social_posts")).toEqual(
      expect.arrayContaining(images),
    );
    expect(
      new Set(
        SOCIAL_POST_VARIANT_IDS.map(
          (id) => design.variants[id].background_image_url,
        ),
      ).size,
    ).toBe(3);
  });
  it("fills unused tiles before repeating, but does not rewrite intentionally repeated saved tiles", () => {
    const grid = { layout: "grid_2x2", pool: [images[0], ...images] } as const;
    expect(
      resolveBackgroundImageUrls({
        ...grid,
        pool: [...grid.pool],
        urls: [images[0]],
      }),
    ).toEqual(images.slice(0, 4));
    expect(
      resolveBackgroundImageUrls({
        layout: "split_horizontal",
        pool: images,
        urls: [images[0], images[0]],
      }),
    ).toEqual([images[0], images[0]]);
  });
  it("moves crop focus with swapped photos and centres a replacement", () => {
    const grid = patchVariantBackground(
      design.variants.square,
      { layout: "grid_2x2" },
      images,
    );
    const crop = patchVariantBackground(
      grid,
      { focus: { index: 0, x: 10, y: 80 } },
      images,
    );
    const updated = patchVariantBackground(
      crop,
      { slotIndex: 1, slotUrl: images[4] },
      images,
    );
    expect(updated.focus?.[1]).toEqual({ x: 10, y: 80 });
    expect(new Set(updated.background_image_urls).size).toBe(4);
    expect(
      patchVariantBackground(
        updated,
        { slotIndex: 1, slotUrl: images[5] },
        images,
      ).focus?.[1],
    ).toEqual({ x: 50, y: 50 });
    expect(
      updateSocialPostsDocumentSchema.safeParse({
        variants: {
          ...design.variants,
          square: { ...crop, focus: [{ x: -1, y: 101 }] },
        },
      }).success,
    ).toBe(false);
  });
  it("matches CSS cover and contain in the PNG renderer", () => {
    const photo = { width: 1000, height: 500 };
    expect(imagePlacement(photo, 500, 500, "100% 0%", false)).toEqual({
      x: -500,
      y: 0,
      w: 1000,
      h: 500,
    });
    expect(imagePlacement(photo, 500, 500, "0% 50%", true)).toEqual({
      x: 0,
      y: 125,
      w: 500,
      h: 250,
    });
  });
});
