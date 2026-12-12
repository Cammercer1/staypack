import { artworkInk } from "@/lib/branding/contrast";
import { resolveAgencyLogos } from "@/lib/branding/logos";
import { SocialPostBackground } from "@/components/collateral/social/SocialPostBackground";
import { inspectionLine, occasions } from "@/lib/collateral/social/campaign";
import { formatListingFeaturesLine } from "@/lib/collateral/social/listingFeatures";
import type { SocialPostVariantId } from "@/lib/collateral/social/formats";
import type { SocialPostsDocumentJson, SocialPostLayers } from "../../types";
import { PhotoCampaign } from "./PhotoCampaign";

export type CampaignCanvasProps = {
  document: SocialPostsDocumentJson;
  variantId: SocialPostVariantId;
  width: number;
  height: number;
  layers: SocialPostLayers;
  thumbnail?: boolean;
};

export function CampaignCanvas(props: CampaignCanvasProps) {
  const { document: doc, variantId, width, height, layers, thumbnail } = props;
  const { agency, campaign, agent } = doc;
  if (!campaign) return null;
  if (campaign.design && campaign.design !== "panel")
    return <PhotoCampaign {...props} />;
  const variant = doc.variants[variantId];
  const wide = variantId === "wide",
    story = variantId === "story";
  const fill = agency.primary_colour || "#00343a";
  const ink = artworkInk(fill);
  const logos = resolveAgencyLogos(agency);
  const onDark =
    campaign.logoBackground === "dark" ||
    (campaign.logoBackground !== "light" &&
      !!logos.onDark &&
      (ink === "#ffffff" || !logos.onLight));
  const logo = onDark
    ? logos.onDark || logos.onLight
    : logos.onLight || logos.onDark;
  const when = inspectionLine(campaign);
  const [day, hours] = when.split(" · ");
  // Keep street number ranges on one line even in narrow layouts.
  const title = (layers.title.text.trim() || doc.listing.address).replace(
    /(\d)([-–])(?=\d)/g,
    "$1\u2060$2\u2060",
  );
  const features =
    layers.features.enabled &&
    formatListingFeaturesLine(doc.listing, layers.features);
  const agentLine =
    layers.agent.enabled &&
    [agent.name, agent.phone].filter(Boolean).join("  ·  ");
  const extra = [
    layers.subcopy.enabled && layers.subcopy.text.trim(),
    features,
    agentLine,
  ].filter(Boolean);
  const condensed = title.length > 45 || extra.length > 1;
  const tight = wide && (extra.length >= 2 || title.length > 55);
  const heading = "var(--collateral-heading-font)";
  const titleSize = wide
    ? tight
      ? 32
      : condensed
        ? 35
        : 44
    : story
      ? condensed
        ? 56
        : 65
      : condensed
        ? 48
        : 60;
  return (
    <div
      data-social-canvas={thumbnail ? undefined : true}
      data-design="panel"
      data-campaign={campaign.kind}
      className="relative flex overflow-hidden"
      style={{
        width,
        height,
        backgroundColor: fill,
        color: ink,
        flexDirection: wide ? "row-reverse" : "column",
        fontFamily: "var(--collateral-body-font)",
      }}
    >
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <SocialPostBackground
          layout={variant.background_layout}
          imageUrls={variant.background_image_urls}
          imageUrl={variant.background_image_url}
          focus={variant.focus}
        />
      </div>
      <div
        data-brand-band
        className="flex shrink-0 flex-col justify-center"
        style={{
          width: wide ? "49%" : "100%",
          minHeight: wide ? "100%" : story ? "36%" : "27%",
          gap: wide ? (tight ? 9 : 13) : 18,
          padding: wide
            ? "176px 42px 38px"
            : story
              ? "62px 64px 270px"
              : "46px 55px 54px",
          overflowWrap: "anywhere",
        }}
      >
        <p
          style={{
            fontSize: wide ? 26 : story ? 40 : 32,
            fontWeight: 700,
            lineHeight: 1.15,
          }}
        >
          {occasions[campaign.kind].toUpperCase()}
        </p>
        {campaign.kind === "open" && (
          <p
            style={{
              fontSize: wide ? (tight ? 38 : 44) : story ? 74 : 56,
              fontWeight: 700,
              fontFamily: heading,
              lineHeight: 1.13,
            }}
          >
            {when ? (
              <>
                <span>{day}</span>
                {!wide && !story && <span> · </span>}
                <span
                  style={{
                    display: wide || story ? "block" : "inline-block",
                    whiteSpace: "nowrap",
                  }}
                >
                  {hours}
                </span>
              </>
            ) : (
              "Add inspection time"
            )}
          </p>
        )}
        <p
          style={{
            textWrap: "balance",
            fontSize: when ? titleSize * 0.86 : titleSize,
            fontWeight: 700,
            fontFamily: heading,
            lineHeight: 1.15,
          }}
        >
          {title}
        </p>
        {extra.map((line, index) => (
          <p
            key={index}
            style={{
              fontSize: wide ? (tight ? 26 : 29) : story ? 44 : 36,
              fontWeight: 500,
              lineHeight: 1.2,
            }}
          >
            {line}
          </p>
        ))}
      </div>
      {layers.logo.enabled && logo ? (
        <div
          className="absolute"
          style={{
            top: story ? 240 : wide ? 38 : 52,
            left: wide ? 42 : 0,
            backgroundColor: onDark
              ? ink === "#ffffff"
                ? fill
                : "#112d31"
              : "#ffffff",
            padding: "24px 38px",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            data-logo-tone="original"
            src={logo}
            alt={agency.name}
            className="block object-contain object-left"
            style={{ width: wide ? 216 : 270, height: wide ? 70 : 88 }}
          />
        </div>
      ) : !logo && agency.name ? (
        <p
          className="absolute"
          style={{
            top: story ? 240 : 42,
            left: 0,
            backgroundColor: fill,
            padding: "20px 44px",
            maxWidth: wide ? "49%" : "90%",
            fontWeight: 700,
            fontSize: wide ? 28 : 36,
            lineHeight: 1.2,
          }}
        >
          {agency.name}
        </p>
      ) : null}
    </div>
  );
}
