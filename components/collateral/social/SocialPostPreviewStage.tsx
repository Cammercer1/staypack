"use client";

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { BrandFontLoader } from "@/components/settings/BrandFontLoader";

import { SocialPostFormatPicker } from "@/components/collateral/social/SocialPostFormatPicker";
import { SocialPostCanvas } from "@/lib/collateral/templates/social/branded/SocialPostCanvas";
import {
  getSocialPostDesignSize,
  type SocialPostVariantId,
} from "@/lib/collateral/social/formats";
import type { SocialPostsDocumentJson } from "@/lib/collateral/templates/types";

type Props = {
  document: SocialPostsDocumentJson;
  artworkOnly?: boolean;
  activeVariantId: SocialPostVariantId;
  previewStyle: CSSProperties;
  fonts: {
    heading_font_family: string;
    body_font_family: string;
    heading_font_file_url: string | null;
    body_font_file_url: string | null;
  };
  measureFonts: {
    headingFontFamily: string;
    bodyFontFamily: string;
  };
  onVariantChange: (variantId: SocialPostVariantId) => void;
};

export function SocialPostPreviewStage({
  document,
  artworkOnly,
  activeVariantId,
  previewStyle,
  fonts,
  measureFonts,
  onVariantChange,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState({ width: 400, height: 600 });

  const [photoMessage, setPhotoMessage] = useState("Loading photos…");
  const checkPhotos = useCallback(() => {
    const photos = Array.from(
      viewportRef.current?.querySelectorAll<HTMLImageElement>(
        "[data-social-photo]",
      ) ?? [],
    );
    if (
      !photos.length ||
      photos.some((photo) => photo.complete && !photo.naturalWidth)
    ) {
      setPhotoMessage("Photo unavailable. Choose another in Photos.");
    } else {
      setPhotoMessage(
        photos.some((photo) => !photo.complete) ? "Loading photos…" : "",
      );
    }
  }, []);

  // A cached photo may have completed before hydration. A newly selected size
  // or crop may introduce a different set of images without resizing the stage.
  const variant = document.variants[activeVariantId];
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(checkPhotos);
    return () => cancelAnimationFrame(frame);
  }, [variant, checkPhotos]);

  const designSize = useMemo(
    () => getSocialPostDesignSize(activeVariantId),
    [activeVariantId],
  );

  useLayoutEffect(() => {
    const node = viewportRef.current;
    if (!node) return;

    const update = () => {
      setViewportSize({
        width: node.clientWidth,
        height: node.clientHeight,
      });
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const frameSize = designSize;
  const fitScale = useMemo(() => {
    const pad = 32;
    const availableWidth = Math.max(1, viewportSize.width - pad);
    const availableHeight = Math.max(1, viewportSize.height - pad);
    return Math.min(
      1,
      availableWidth / frameSize.width,
      availableHeight / frameSize.height,
    );
  }, [frameSize.height, frameSize.width, viewportSize]);

  const layoutWidth = Math.round(frameSize.width * fitScale);
  const layoutHeight = Math.round(frameSize.height * fitScale);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {!artworkOnly && (
        <div className="shrink-0 border-b border-base-300 px-3 py-2 sm:px-5">
          <SocialPostFormatPicker
            activeVariantId={activeVariantId}
            onVariantChange={onVariantChange}
          />
        </div>
      )}

      <div
        ref={viewportRef}
        onLoadCapture={checkPhotos}
        onErrorCapture={checkPhotos}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-base-200 p-4 sm:p-6"
        style={previewStyle}
      >
        <BrandFontLoader fonts={fonts} />
        {photoMessage && (
          <p
            aria-live="polite"
            className="pointer-events-none absolute z-10 max-w-[90%] rounded-lg bg-base-100 px-3 py-2 text-center text-sm font-medium text-base-content shadow"
          >
            {photoMessage}
          </p>
        )}

        <div
          className="relative shrink-0 shadow-lg"
          style={{ width: layoutWidth, height: layoutHeight }}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{
              width: frameSize.width,
              height: frameSize.height,
              transform: `scale(${fitScale})`,
            }}
          >
            <SocialPostCanvas
              document={document}
              variantId={activeVariantId}
              previewWidth={designSize.width}
              previewHeight={designSize.height}
              fonts={measureFonts}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
