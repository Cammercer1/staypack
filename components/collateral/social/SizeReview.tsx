"use client";

import { useState, type ComponentProps } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SOCIAL_POST_FORMATS,
  SOCIAL_POST_VARIANT_IDS,
  type SocialPostVariantId,
} from "@/lib/collateral/social/formats";
import { SocialPostPreviewStage } from "./SocialPostPreviewStage";

type Preview = ComponentProps<typeof SocialPostPreviewStage>;
export function SizeReview({
  preview,
  onClose,
  onExport,
}: {
  preview: Preview;
  onClose: () => void;
  onExport: (ids: SocialPostVariantId[]) => void;
}) {
  const [selected, setSelected] = useState<SocialPostVariantId[]>([
    ...SOCIAL_POST_VARIANT_IDS,
  ]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        data-theme="staypack-workspace"
        className="max-h-[90dvh] overflow-y-auto bg-base-100 text-base-content sm:max-w-4xl"
      >
        <DialogHeader>
          <DialogTitle>Review sizes</DialogTitle>
          <DialogDescription>
            Choose the files you need. Select any preview to edit that size.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-3">
          {SOCIAL_POST_VARIANT_IDS.map((id) => {
            const format = SOCIAL_POST_FORMATS[id];
            return (
              <div key={id} className="min-w-0">
                <div className="relative h-56 overflow-hidden rounded-xl sm:h-72">
                  <SocialPostPreviewStage
                    {...preview}
                    activeVariantId={id}
                    artworkOnly
                  />
                  <button
                    type="button"
                    aria-label={`Edit ${format.label}`}
                    className="absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                    onClick={() => {
                      preview.onVariantChange(id);
                      onClose();
                    }}
                  />
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={selected.includes(id)}
                    onChange={() =>
                      setSelected((prev) =>
                        prev.includes(id)
                          ? prev.filter((i) => i !== id)
                          : [...prev, id],
                      )
                    }
                  />
                  {format.label}
                  <span className="ml-auto text-xs font-normal">
                    {format.widthPx} × {format.heightPx}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-base-100 py-2">
          <button
            className="du-btn du-btn-ghost min-h-11"
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="du-btn du-btn-primary min-h-11"
            type="button"
            disabled={!selected.length}
            onClick={() => {
              onClose();
              onExport(
                SOCIAL_POST_VARIANT_IDS.filter((id) => selected.includes(id)),
              );
            }}
          >
            {!selected.length
              ? "Choose a size"
              : selected.length === 1
                ? "Download image"
                : `Download ${selected.length} as ZIP`}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
