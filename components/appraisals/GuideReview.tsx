"use client";

import { useState } from "react";
import type { EvidenceAssessment } from "@/lib/appraisals/assessComparables";
import type { AppraisalKind } from "@/lib/appraisals/resolveAppraisalInput";

type Props = {
  assessment: EvidenceAssessment;
  kind: AppraisalKind;
  amounts: (number | null)[];
  custom: boolean;
  onReview: () => void;
};

// Compare against what's on screen, including unsaved edits. No trial price is shown.
export function GuideReview({
  assessment,
  kind,
  amounts,
  custom,
  onReview,
}: Props) {
  const [kept, setKept] = useState("");
  const [min, max, mid] = amounts;
  const point = mid ?? (min && max ? (min + max) / 2 : null);
  const key = [assessment.assessedAt, min, max, mid].join("|");
  if (!point || kept === key) return null;
  const { local, sample, thin, scattered } = assessment;
  const rent = kind === "lease";
  const outside =
    local != null && (local < (min ?? point) || local > (max ?? point));
  const mismatch = outside && Math.abs(local / point - 1) > (rent ? 0.1 : 0.15);
  if (!mismatch && !thin && !scattered) return null;
  const step = rent ? 5 : 5000;
  const amount =
    local && "$" + (Math.round(local / step) * step).toLocaleString("en-AU");
  const label = rent ? "rent" : "sale price";
  const guide = custom ? "your guide" : "the StayPack guide";
  return (
    <div
      role="status"
      className="du-alert du-alert-warning du-alert-vertical min-w-0 items-start gap-2 text-left text-sm"
    >
      <div className="space-y-1">
        <h4 className="font-semibold">Review the {label} guide</h4>
        {mismatch && (
          <p>
            {rent
              ? `Asking rents for ${sample} similar homes are around ${amount} a week`
              : `Recent sales of ${sample} similar homes are around ${amount}`}
            , {local < point ? "below" : "above"} {guide}.
          </p>
        )}
        {thin ? (
          <p>There are too few close matches to verify this guide.</p>
        ) : scattered ? (
          <p>Prices vary widely. Check size, condition and inclusions.</p>
        ) : null}
        {rent && mismatch && <p>Actual lease prices are unconfirmed.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="du-btn du-btn-sm min-h-11"
          onClick={onReview}
        >
          {rent ? "Review rentals" : "Review sales"}
        </button>
        <button
          type="button"
          className="du-btn du-btn-sm du-btn-ghost min-h-11"
          onClick={() => setKept(key)}
        >
          Keep guide
        </button>
      </div>
    </div>
  );
}
