"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { packageSocialImages } from "@/lib/collateral/social/packageSocialImages";
import {
  campaignError,
  suggestedCaption,
} from "@/lib/collateral/social/campaign";
import { recordActivity } from "@/lib/social/activity";
import type { SocialPostVariantId as Size } from "@/lib/collateral/social/formats";
import type { SocialPostsDocumentJson as Design } from "@/lib/collateral/templates/types";
import type { Listing } from "@/lib/types";

type Batch = { revision?: string; images: Map<Size, Blob> };

function download(blob: Blob, filename: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}

async function upload(id: string, batch: Batch) {
  for (const [variant, blob] of batch.images) {
    const body = new FormData();
    body.append("variant", variant);
    if (batch.revision) body.append("revision", batch.revision);
    body.append("png", blob, variant + ".png");
    const response = await fetch(`/api/collateral/${id}/export-png`, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(90_000),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.collateral)
      throw new Error(
        payload?.error || "The library did not accept the image.",
      );
    batch.images.delete(variant);
  }
}

const subscribe = () => () => {};
function supportsFileShare() {
  try {
    const probe = new File(["png"], "property.png", { type: "image/png" });
    return (
      typeof navigator.share === "function" &&
      !!navigator.canShare?.({ files: [probe] })
    );
  } catch {
    return false;
  }
}

export function useSocialOutput(id: string, listing: Listing, design: Design) {
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [shareFile, setShareFile] = useState<File | null>(null);
  const shareSupported = useSyncExternalStore(
    subscribe,
    supportsFileShare,
    () => false,
  );
  const [copied, setCopied] = useState(false);
  const remaining = useRef<Batch | null>(null);
  const syncLock = useRef(false);
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const from = new URLSearchParams(window.location.search).get("from");
    recordActivity(
      "preview",
      from === "recent" || from === "brochure" || from === "picker"
        ? from
        : "library",
    );
    return () => window.clearTimeout(copyTimer.current);
  }, []);

  const clear = useCallback(() => {
    setShareFile(null);
    setCopied(false);
    setProgress("");
    setError("");
  }, []);

  function discardFailedSync() {
    if (syncLock.current) return;
    remaining.current = null;
    setSyncError("");
  }

  async function sync() {
    const batch = remaining.current;
    if (!batch || syncLock.current) return;
    syncLock.current = true;
    setSyncing(true);
    setSyncError("");
    try {
      await upload(id, batch);
      remaining.current = null;
      recordActivity("synced", "editor");
    } catch (e) {
      recordActivity("sync_error", "editor");
      setSyncError(e instanceof Error ? e.message : "Library upload failed.");
    } finally {
      syncLock.current = false;
      setSyncing(false);
    }
  }

  async function deliver(
    saved: Design,
    images: Map<Size, Blob>,
    share: boolean,
  ) {
    const { blob, filename } = await packageSocialImages(
      listing.property_address || "property",
      images,
    );
    const size = images.size === 1 ? [...images.keys()][0] : undefined;
    const file = share
      ? new File([blob], filename, { type: "image/png" })
      : null;
    if (file && navigator.canShare?.({ files: [file] })) {
      // Sharing requires a fresh user gesture after async rendering.
      setShareFile(file);
      setProgress("Image ready. Tap Share now to choose an app.");
    } else {
      download(blob, filename);
      setProgress(
        images.size === 1
          ? "Image download started."
          : `ZIP download started for ${images.size} images.`,
      );
      recordActivity(size ? "download" : "bundle", "editor", size, listing);
    }
    remaining.current = { revision: saved.revision, images: new Map(images) };
    void sync();
  }

  async function shareNow() {
    if (!shareFile) return;
    try {
      await navigator.share({ files: [shareFile] });
      recordActivity("share", "editor", design.active_variant_id, listing);
      setProgress("Image shared.");
      setShareFile(null);
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setError("Could not share this image. Download the PNG instead.");
      setShareFile(null);
      setProgress("");
    }
  }

  async function copyCaption() {
    const issue = campaignError(design);
    if (issue) {
      setError(issue);
      return;
    }
    const caption = design.campaign?.caption ?? suggestedCaption(design);
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
      setError("");
      recordActivity("caption", "editor", design.active_variant_id);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2600);
    } catch {
      setError("Open Post and select the caption to copy it manually.");
      const field =
        document.querySelector<HTMLTextAreaElement>("#social-caption");
      field?.focus();
      field?.select();
    }
  }

  return {
    clear,
    discardFailedSync,
    deliver,
    copyCaption,
    shareNow,
    shareSupported,
    shareFile,
    copied,
    progress,
    setProgress,
    error,
    setError,
    sync,
    syncing,
    syncError,
  };
}
