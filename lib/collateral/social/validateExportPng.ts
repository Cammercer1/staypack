import { getSocialPostDesignSize, type SocialPostVariantId } from "./formats";

/** Reject empty or obviously broken captures before upload. */
export function validateSocialPostPngBytes(byteLength: number) {
  const MIN_BYTES = 15_000;
  if (byteLength < MIN_BYTES) {
    throw new Error(
      "Export looks empty or incomplete — check images load in the preview, then try again.",
    );
  }
}

/** Reject mismatched formats and truncated files before writing to storage. */
export function validateSocialPng(
  bytes: Uint8Array,
  variant: SocialPostVariantId,
) {
  validateSocialPostPngBytes(bytes.length);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { width, height } = getSocialPostDesignSize(variant);
  if (
    view.getUint32(0) !== 0x89504e47 ||
    view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(12) !== 0x49484452 ||
    view.getUint32(16) !== width ||
    view.getUint32(20) !== height ||
    view.getUint32(bytes.length - 8) !== 0x49454e44
  ) {
    throw new Error(
      "The PNG is incomplete or has the wrong dimensions. Please prepare it again.",
    );
  }
}
