"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  socialDesigns,
  type SocialDesign,
} from "@/lib/collateral/social/artDirection";
import { getSocialPostDesignSize } from "@/lib/collateral/social/formats";
import { getLayersForVariant } from "@/lib/collateral/social/variantLayers";
import { CampaignCanvas } from "@/lib/collateral/templates/social/branded/CampaignCanvas";
import type { SocialPostsDocumentJson } from "@/lib/collateral/templates/types";
import { cn } from "@/lib/utils";

export function DesignPicker({
  document: doc,
  previewStyle,
  onChoose,
}: {
  document: SocialPostsDocumentJson;
  previewStyle: CSSProperties;
  onChoose: (design: SocialDesign) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const variantId = doc.active_variant_id;
  const { width, height } = getSocialPostDesignSize(variantId);
  const [frameWidth, setFrameWidth] = useState(64);
  const layers = getLayersForVariant(doc, variantId);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setFrameWidth(entry.contentRect.width),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const campaign = doc.campaign;
  if (!campaign) return null;
  return (
    <div role="group" aria-label="Design" style={previewStyle}>
      <h2 className="text-sm font-semibold">Design</h2>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {socialDesigns.map((design, i) => {
          const active = (campaign.design ?? "panel") === design;
          return (
            <button
              type="button"
              key={design}
              aria-pressed={active}
              onClick={() => {
                if (!active) onChoose(design);
              }}
              className={cn(
                "min-w-0 overflow-hidden rounded-lg border p-1 transition-colors",
                active
                  ? "border-primary bg-primary text-primary-content"
                  : "border-base-300 hover:bg-base-200",
              )}
            >
              <div
                ref={i === 0 ? frame : undefined}
                aria-hidden="true"
                className="pointer-events-none relative overflow-hidden rounded-sm bg-base-200 text-left"
                style={{ aspectRatio: width / height }}
              >
                <div
                  className="absolute left-0 top-0 origin-top-left"
                  style={{ transform: `scale(${frameWidth / width})` }}
                >
                  <CampaignCanvas
                    thumbnail
                    document={{ ...doc, campaign: { ...campaign, design } }}
                    variantId={variantId}
                    layers={layers}
                    width={width}
                    height={height}
                  />
                </div>
              </div>
              <span className="mt-1.5 block text-[11px] font-semibold sm:text-xs">
                {design[0].toUpperCase() + design.slice(1)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
