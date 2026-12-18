"use client";

import { useState } from "react";
import { AppraisalWorkspace } from "@/components/appraisals/AppraisalWorkspace";
import { NewStrAppraisalFlow } from "@/components/str-appraisals/NewStrAppraisalFlow";
import type { Listing } from "@/lib/types";
import type { RegressionFixtures } from "./lintRegressionFixtures";
import { appraisalPreviewDraft } from "./appraisalPreview";

export function AppraisalJourneyPreview({ fixtures, kind }: { fixtures: RegressionFixtures; kind: "lease" | "sales" }) {
  const [draft, setDraft] = useState<{ id: string; listing: Listing } | null>(null);
  return <section className="min-w-0 space-y-5">
    <p className="text-sm">Use a saved property or try 78 Sample Street, Manly NSW 2095. Only use fictional details. Search, publication and PDF responses are simulated.</p>
    {draft ? <AppraisalWorkspace initialListing={draft.listing} initialAppraisal={appraisalPreviewDraft(fixtures, draft.id, draft.listing, kind)} archived={false} />
      : <NewStrAppraisalFlow kind={kind} storageKey={"preview:" + kind} initialListing={null} onDraftCreated={(id, listing) => setDraft({ id, listing })} />}
  </section>;
}
