"use client";

import { CalendarDays, Check, RotateCcw } from "lucide-react";
import type { CSSProperties } from "react";
import { DesignPicker } from "./DesignPicker";
import {
  changeOccasion,
  inspectionError,
  localDay,
  occasions,
  suggestedCaption,
} from "@/lib/collateral/social/campaign";
import type {
  SocialCampaign,
  SocialPostsDocumentJson,
} from "@/lib/collateral/templates/types";
import type { SocialPostDocumentUpdate } from "./socialPostDraft";
import { cn } from "@/lib/utils";

export function PostDetails({
  document: doc,
  previewStyle,
  onChange,
  lease,
}: {
  document: SocialPostsDocumentJson;
  previewStyle: CSSProperties;
  onChange: (change: SocialPostDocumentUpdate) => void;
  lease: boolean;
}) {
  const post = doc.campaign ?? { kind: "classic" };
  const suggested = suggestedCaption(doc);
  const edited = post.caption !== undefined;
  const issue = inspectionError(post);
  const options = [lease ? "lease" : "listing", "open", "classic"] as const;

  function update(patch: Partial<SocialCampaign>) {
    onChange({ ...doc, campaign: { ...post, ...patch } });
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold">Post type</h2>
        <div
          className="mt-2 grid grid-cols-3 gap-1.5"
          role="group"
          aria-label="Post type"
        >
          {options.map((kind) => (
            <button
              type="button"
              key={kind}
              aria-pressed={post.kind === kind}
              onClick={() => onChange(changeOccasion(doc, kind))}
              className={cn(
                "min-h-11 rounded-lg border px-1 text-xs font-semibold transition-colors sm:text-sm",
                post.kind === kind
                  ? "border-primary bg-primary text-primary-content"
                  : "border-base-300 hover:bg-base-200",
              )}
            >
              {occasions[kind]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs leading-5 text-base-content/75">
          {post.kind === "classic"
            ? "Use the original layout with independent styling and visibility for each size."
            : "Wording and visibility apply to all three sizes. Choose photos and adjust the crop for each size."}
        </p>
      </div>
      {post.kind !== "classic" && (
        <DesignPicker
          document={doc}
          previewStyle={previewStyle}
          onChoose={(design) => update({ design })}
        />
      )}
      {post.kind === "open" && (
        <div className="space-y-2 rounded-xl border border-base-300 bg-base-200/50 p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <CalendarDays className="size-4" />
            Inspection time
          </h3>
          <div className="grid min-w-0 grid-cols-2 gap-2">
            {(["date", "start", "end"] as const).map((name) => (
              <label
                key={name}
                className={cn(
                  "min-w-0 space-y-1 text-xs font-medium",
                  name === "date" && "col-span-2",
                )}
              >
                <span>
                  {name === "date"
                    ? "Date"
                    : name === "start"
                      ? "Starts"
                      : "Ends"}
                </span>
                <input
                  className="block min-h-11 w-full min-w-0 rounded-lg border border-base-300 bg-base-100 px-2 text-base sm:text-sm"
                  type={name === "date" ? "date" : "time"}
                  min={name === "date" ? localDay() : undefined}
                  value={post[name] ?? ""}
                  onChange={(event) => update({ [name]: event.target.value })}
                />
              </label>
            ))}
          </div>
          <p className="text-xs leading-5 text-base-content/80">
            {issue || "Use local time at the property."}
          </p>
        </div>
      )}
      <div>
        <div className="mb-2 flex min-h-8 items-center justify-between">
          <label htmlFor="social-caption" className="text-sm font-semibold">
            Caption
          </label>
          {edited && (
            <button
              type="button"
              className="du-btn du-btn-ghost du-btn-xs min-h-9"
              onClick={() =>
                update({ caption: undefined, captionSource: undefined })
              }
            >
              <RotateCcw className="size-3.5" />
              Use suggested
            </button>
          )}
        </div>
        <textarea
          id="social-caption"
          maxLength={2200}
          rows={6}
          className="block min-h-28 w-full resize-y rounded-lg border border-base-300 bg-base-100 p-3 text-base leading-relaxed md:text-sm"
          value={post.caption ?? suggested}
          onChange={(event) =>
            update({ caption: event.target.value, captionSource: suggested })
          }
        />
        {edited && post.captionSource !== suggested ? (
          <div className="mt-2 rounded-lg bg-warning/15 p-3 text-sm">
            Check your caption against the new date and details.
            <button
              type="button"
              onClick={() => update({ captionSource: suggested })}
              className="du-btn du-btn-sm mt-2 min-h-10"
            >
              <Check className="size-4" />
              Keep edited caption
            </button>
          </div>
        ) : (
          <p className="mt-2 text-xs leading-5 text-base-content/75">
            {edited
              ? "Your edits are saved with this post."
              : "Check the listing status and your permission to advertise before sharing."}
          </p>
        )}
      </div>
    </div>
  );
}
