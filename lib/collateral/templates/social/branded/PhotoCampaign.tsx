import { SocialPostBackground } from "@/components/collateral/social/SocialPostBackground";
import { artworkInk } from "@/lib/branding/contrast";
import { resolveAgencyLogos } from "@/lib/branding/logos";
import { normalizeHexColour } from "@/lib/collateral/social/agentStyle";
import {
  artworkAddress,
  photoShade,
} from "@/lib/collateral/social/artDirection";
import { inspectionLine, occasions } from "@/lib/collateral/social/campaign";
import { formatListingFeaturesLine } from "@/lib/collateral/social/listingFeatures";
import type { CollateralBrandSlice, SocialCampaign } from "../../types";
import type { CampaignCanvasProps } from "./CampaignCanvas";

const heading = "var(--collateral-heading-font)";
const display = "var(--font-display, Georgia), serif";

function keepRanges(text: string) {
  return text.replace(/(\d)([-–])(?=\d)/g, "$1\u2060$2\u2060");
}

// Reverse artwork uses the supplied light mark directly on photography.
// Keep the colour mark on paper unless the agent chooses another surface.
function campaignBrand(
  agency: CollateralBrandSlice,
  campaign: SocialCampaign,
  logoEnabled: boolean,
  wide: boolean,
) {
  const gallery = campaign.design === "gallery";
  const primary = normalizeHexColour(agency.primary_colour, "#00343a");
  const dark = artworkInk(primary) === "#ffffff" ? primary : "#111d29";
  const text = normalizeHexColour(agency.text_colour, "#191919");
  const logos = resolveAgencyLogos(agency);
  const reversed =
    campaign.logoBackground === "dark" ||
    (campaign.logoBackground !== "light" &&
      !!logos.onDark &&
      (!gallery || !logos.onLight));
  const logo = reversed
    ? logos.onDark || logos.onLight
    : logos.onLight || logos.onDark;
  const paper = reversed ? dark : "#ffffff";
  const ink = reversed
    ? "#ffffff"
    : artworkInk(text) === "#ffffff"
      ? text
      : "#171717";
  const colour = gallery ? ink : "#ffffff";
  const secondary = normalizeHexColour(agency.accent_colour, "#ffffff");
  const accent =
    [primary, secondary].find((tone) => artworkInk(tone) === "#000000") ??
    "#ffffff";
  const showLogo = logo ? logoEnabled : !!agency.name;
  const onPhoto =
    !gallery &&
    (!logo ||
      (reversed && !!logos.onDark && campaign.logoBackground !== "dark"));
  const mark = showLogo && (
    <div
      className="shrink-0"
      style={{
        alignSelf: "center",
        maxWidth: gallery ? "29%" : "52%",
        color: !gallery && !logo ? "#ffffff" : ink,
        backgroundColor: gallery || onPhoto ? "transparent" : paper,
        padding: gallery || onPhoto ? 0 : wide ? "22px 28px" : "30px 36px",
        fontFamily: heading,
        fontWeight: 700,
        fontSize: wide ? 27 : 36,
        lineHeight: 1.08,
        textAlign: "right",
      }}
    >
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          data-logo-tone="original"
          src={logo}
          alt={agency.name}
          className="block object-contain"
          style={{
            width: wide ? 185 : 235,
            height: wide ? 68 : 92,
            objectPosition: gallery || onPhoto ? "100% 50%" : "50% 50%",
          }}
        />
      ) : (
        agency.name
      )}
    </div>
  );

  return { primary, dark, paper, colour, accent, onPhoto, mark };
}

function typeScale(dense: boolean) {
  return {
    wide: {
      detail: dense ? 25 : 30,
      gallery: dense ? 46 : 58,
      cover: dense ? 62 : 90,
      editorial: dense ? 94 : 128,
      event: dense ? 32 : 38,
      gap: dense ? 8 : 13,
    },
    square: {
      detail: dense ? 31 : 36,
      gallery: 68,
      cover: dense ? 90 : 111,
      editorial: 149,
      event: 46,
      gap: 17,
    },
    story: {
      detail: 43,
      gallery: 78,
      cover: 124,
      editorial: dense ? 200 : 232,
      event: 58,
      gap: 27,
    },
  };
}

export function PhotoCampaign({
  document: doc,
  layers,
  variantId,
  width,
  height,
  thumbnail,
}: CampaignCanvasProps) {
  const { agency, campaign, agent } = doc;
  if (!campaign) return null;
  const { design, kind } = campaign;
  const variant = doc.variants[variantId];
  const gallery = design === "gallery";
  const editorial = design === "editorial";
  const wide = variantId === "wide";
  const story = variantId === "story";
  const { primary, dark, paper, colour, accent, onPhoto, mark } = campaignBrand(
    agency,
    campaign,
    layers.logo.enabled,
    wide,
  );
  const showLogo = !!mark;

  const title = layers.title.text.trim() || doc.listing.address;
  const { headline, street } = artworkAddress(title, doc.listing);
  const label = occasions[kind];
  const [lead, tail] = label.split(" ");
  const [day, time] = inspectionLine(campaign).split(" · ");
  const open = kind === "open";
  const sub = layers.subcopy.enabled && layers.subcopy.text.trim();
  const facts =
    layers.features.enabled &&
    formatListingFeaturesLine(doc.listing, layers.features);
  const contact = layers.agent.enabled
    ? [agent.name?.trim(), agent.phone?.trim()].filter(Boolean)
    : [];
  const byline = contact.length > 0;
  const dense =
    title.length > 54 || !!(sub && facts) || (open && !!(sub || facts));
  const margin = wide ? 54 : 64;
  const foot = story ? 278 : wide ? 44 : 60;
  const top = story ? 245 : wide ? 42 : 56;
  const scale = typeScale(dense)[variantId];
  const { detail } = scale;
  const safeTop = showLogo ? top + (wide ? 120 : 160) : top;
  const besideAgent = wide && byline && !gallery && !editorial;
  // Reserve room for the logo on paper and the agent on landscape covers.
  const lineBudget = besideAgent ? 1300 : showLogo && gallery ? 1220 : 1640;
  const titleSize = Math.max(
    wide ? 38 : 54,
    Math.min(
      gallery ? scale.gallery : scale.cover,
      Math.floor(lineBudget / headline.length),
    ),
  );
  const stops = photoShade(primary, editorial);
  const shade = (
    <div
      className="absolute"
      data-photo-shade={primary}
      data-editorial={editorial || undefined}
      style={{
        // Anchor the fade to the text so extra details on a bright image
        // never push the status above the dark part of the photograph.
        inset: editorial ? 0 : `-85% -${margin}px -${foot}px`,
        backgroundImage: `linear-gradient(to bottom, ${stops.map(({ offset, colour }) => colour + " " + offset * 100 + "%").join(",")})`,
      }}
    />
  );
  const rule = (
    <div
      style={{
        height: wide ? 5 : 7,
        width: wide ? 72 : 88,
        backgroundColor: accent,
      }}
    />
  );
  const when = open && (
    <div
      className="flex flex-wrap items-baseline"
      style={{
        fontSize: scale.event,
        fontWeight: 700,
        columnGap: ".4em",
        letterSpacing: "-0.025em",
        justifyContent: editorial ? "center" : "flex-start",
      }}
    >
      {time ? (
        <>
          <span>{day}</span>
          <span style={{ fontWeight: 500, whiteSpace: "nowrap" }}>{time}</span>
        </>
      ) : (
        "Add inspection time"
      )}
    </div>
  );

  return (
    <div
      data-social-canvas={thumbnail ? undefined : true}
      data-design={design}
      data-campaign={kind}
      className="relative flex flex-col overflow-hidden"
      style={{
        width,
        height,
        backgroundColor: gallery ? paper : dark,
        color: colour,
        fontFamily: "var(--collateral-body-font)",
        lineHeight: 1.2,
        overflowWrap: "anywhere",
        padding: gallery ? (wide ? "24px 24px 0" : "32px 32px 0") : 0,
      }}
    >
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <SocialPostBackground
          layout={variant.background_layout}
          imageUrls={variant.background_image_urls}
          imageUrl={variant.background_image_url}
          focus={variant.focus}
          gapPx={gallery ? 12 : 4}
        />
        {gallery ? (
          <div
            className="absolute left-0"
            style={{
              bottom: 0,
              padding: wide ? "15px 29px" : "22px 36px",
              color: artworkInk(primary),
              backgroundColor: primary,
              fontSize: wide ? 23 : 30,
              letterSpacing: "0.14em",
              fontWeight: 800,
            }}
          >
            {label.toUpperCase()}
          </div>
        ) : editorial ? (
          shade
        ) : (
          showLogo &&
          onPhoto && (
            <div
              className="absolute inset-x-0 top-0"
              data-scrim="top"
              style={{
                height: story ? 980 : wide ? 252 : 395,
                background:
                  "linear-gradient(to bottom, rgba(0,0,0,.72), rgba(0,0,0,.35) 55%, transparent)",
              }}
            />
          )
        )}
      </div>
      <div
        data-brand-band
        className="flex shrink-0 flex-col"
        style={{
          position: gallery ? "relative" : "absolute",
          inset: gallery ? undefined : 0,
          padding: gallery
            ? wide
              ? "30px 14px 35px"
              : `39px 14px ${foot}px`
            : `${safeTop}px ${margin}px ${foot}px`,
          justifyContent: editorial ? "center" : "flex-end",
          textAlign: editorial ? "center" : "left",
        }}
      >
        <div
          className="relative flex shrink-0"
          style={{
            gap: wide ? 24 : 32,
            alignItems: gallery ? "center" : "flex-end",
          }}
        >
          {!gallery && !editorial && shade}
          <div
            className="relative flex min-w-0 flex-1 flex-col"
            style={{
              gap: scale.gap,
              alignItems: editorial ? "center" : "flex-start",
              fontSize: detail,
            }}
          >
            {editorial ? (
              <>
                <p
                  style={{
                    fontFamily: display,
                    fontWeight: 360,
                    fontSize: scale.editorial,
                    lineHeight: story ? 0.92 : 1,
                    letterSpacing: "-0.055em",
                  }}
                >
                  <span
                    style={{
                      fontStyle: "italic",
                      display: story ? "block" : "inline",
                    }}
                  >
                    {lead}
                  </span>{" "}
                  {tail[0].toUpperCase() + tail.slice(1)}
                </p>
                <div style={{ margin: wide ? "5px 0" : "14px 0" }}>{rule}</div>
                {when}
                <p
                  style={{
                    fontSize: detail * 1.12,
                    fontWeight: 550,
                    textWrap: "balance",
                  }}
                >
                  {keepRanges(title)}
                </p>
              </>
            ) : (
              <>
                {!gallery && (
                  <div
                    className="flex items-center"
                    style={{ gap: 23, marginBottom: wide ? 3 : 9 }}
                  >
                    {rule}
                    <p
                      style={{
                        fontSize: wide ? 24 : 32,
                        fontWeight: 750,
                        letterSpacing: "0.18em",
                      }}
                    >
                      {label.toUpperCase()}
                    </p>
                  </div>
                )}
                <p
                  style={{
                    fontFamily: heading,
                    fontSize: titleSize,
                    lineHeight: 1.07,
                    letterSpacing: "-0.045em",
                    fontWeight: 650,
                    textWrap: "balance",
                  }}
                >
                  {keepRanges(headline)}
                </p>
                {street && (
                  <p
                    style={{
                      fontSize: detail * 1.18,
                      fontWeight: 500,
                      letterSpacing: "-0.018em",
                    }}
                  >
                    {keepRanges(street)}
                  </p>
                )}
                {when}
              </>
            )}
            {sub && <p style={{ textWrap: "balance" }}>{sub}</p>}
            {facts && <p style={{ fontWeight: 600 }}>{facts}</p>}
            {byline && !besideAgent && (
              <p
                style={{
                  fontSize: detail * 0.9,
                  fontWeight: 500,
                  marginTop: wide ? 2 : 12,
                }}
              >
                {contact.join("  ·  ")}
              </p>
            )}
          </div>
          {gallery
            ? mark
            : besideAgent && (
                <div
                  className="relative shrink-0 text-right"
                  style={{ maxWidth: "32%", fontSize: 26, lineHeight: 1.4 }}
                >
                  {contact.map((line, i) => (
                    <p key={i} style={{ fontWeight: i ? 450 : 700 }}>
                      {line}
                    </p>
                  ))}
                </div>
              )}
        </div>
      </div>
      {!gallery && showLogo && (
        <div
          className="absolute flex justify-end"
          style={{
            top: story || onPhoto ? top : 0,
            right: margin,
            left: margin,
          }}
        >
          {mark}
        </div>
      )}
    </div>
  );
}
