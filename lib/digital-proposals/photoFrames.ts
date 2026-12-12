import type { CSSProperties } from "react";
import type { ProposalPhotoSelection } from "./photos";

export type PhotoFrame = NonNullable<ProposalPhotoSelection["frames"]>[number];

/**
 * The parent clips to the intended slot. Oversizing the image box on one axis
 * and centring the retained area keeps the specified strip outside every aspect
 * ratio, without stretching the photo, re-encoding it or changing its URL.
 * min-height also works with Next Image's inline fill dimensions.
 */
export function photoFrameStyle(frame?: PhotoFrame): CSSProperties | undefined {
  if (!frame) return;
  const top = frame.edge === "top";
  // A panoramic slot may cut away extra height. Keep its centre on the
  // remaining part of the photo, rather than displaying just sky or floor.
  const centreY = 50 + (top ? frame.trim : -frame.trim) / 2;
  return {
    minHeight: `${10000 / (100 - frame.trim)}%`,
    objectFit: "cover",
    objectPosition: `${frame.focus}% ${centreY}%`,
    ...(top && { translate: `0 -${frame.trim}%` }),
  };
}

export function selectedPhotoStyle(selection: ProposalPhotoSelection | undefined, url: string) {
  return photoFrameStyle(selection?.frames?.find(frame => frame.imageUrl === url));
}
