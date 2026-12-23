"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { ArrowLeft } from "lucide-react";
import { PropertyStartFlow } from "@/components/properties/PropertyStartFlow";
import { appraisalKindLabels, appraisalPath, type WorkspaceAppraisalKind } from "@/lib/appraisals/workspaceTypes";
import { strAppraisalPath } from "@/lib/str-appraisals/types";
import { readPrivateResponse } from "./useRemoteOptions";
import { ClientPicker } from "@/components/clients/ClientPicker";
import { generalRecipient, recipientSchema, type RecipientValues } from "@/lib/str-appraisals/validation";
import { confirmAppraisal } from "@/lib/appraisals/appraisalConfirmation";
import { appraisalInputError, hasStaleAppraisal, resolveAppraisalInput } from "@/lib/appraisals/resolveAppraisalInput";
import { hasSalesAppraisalComps } from "@/lib/sales-appraisal/generateSalesAppraisalForListing";
import { hasLeaseAppraisalComps } from "@/lib/lease-appraisal/leaseAppraisalData";
import type { ReviewedProperty } from "@/lib/listings/appraisalPhotos";
import type { Listing } from "@/lib/types";

export function NewStrAppraisalFlow({ initialListing, initialRecipient = generalRecipient, storageKey, kind, onDraftCreated }: {
  onDraftCreated?: (reportId: string, listing: Listing) => void;
  initialRecipient?: RecipientValues; kind?: WorkspaceAppraisalKind; initialListing: Listing | null; storageKey: string;
}) {
  const router = useRouter();
  const product = kind ?? "str";
  const [recipient, setRecipient] = useState(initialRecipient);
  const [clientErrors, setClientErrors] = useState<Partial<Record<"name" | "email" | "phone", string>>>({});
  const [navigating, startNavigation] = useTransition();
  const [submitting, setSubmitting] = useState(false);
  const creating = navigating || submitting;
  const request = useRef<{ listingId: string; id: string } | null>(null);
  async function create(listing: ReviewedProperty, editFirst = false) {
    const parsed = recipientSchema.safeParse(recipient);
    if (!parsed.success) {
      setClientErrors(Object.fromEntries(parsed.error.issues.map(issue => [String(issue.path[0]), issue.message])));
      throw new Error("Check the contact details before creating the appraisal.");
    }
    setClientErrors({}); setSubmitting(true);
    try {
      const requestKey = `${storageKey}:appraisal-request:${product}:${listing.id}`;
      if (request.current?.listingId !== listing.id) {
        let id: string | null = null;
        try { id = sessionStorage.getItem(requestKey); } catch { /* Storage can be unavailable. */ }
        if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) id = crypto.randomUUID();
        request.current = { listingId: listing.id, id };
        try { sessionStorage.setItem(requestKey, id); } catch { /* In-memory retry still works. */ }
      }
      const result = await readPrivateResponse(await fetch(kind ? "/api/appraisals" : "/api/str/appraisals", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(kind ? { kind: product } : {}),
          ...(product !== "str" && { photos: { cover: listing.hero_image_url, selected: listing.selected_image_urls ?? [], reviewToken: listing.photoReviewToken } }),
          listing_id: listing.id, request_id: request.current.id, recipient: parsed.data,
        }),
      }));
      try { sessionStorage.removeItem(requestKey); } catch { /* No stored draft to clear. */ }
      if (product !== "str" && !editFirst && !appraisalInputError(listing) && listing.property_type) {
        confirmAppraisal(result.report.id, listing);
      }
      if (onDraftCreated) onDraftCreated(result.report.id, listing);
      else startNavigation(() => {
        router.push(kind ? appraisalPath(result.report.id, product) : strAppraisalPath(result.report.id));
        if (product === "str") router.refresh();
      });
    } finally { setSubmitting(false); }
  }
  function appraisalAction(listing: Listing) {
    if (appraisalInputError(listing) || !listing.property_type) return "Complete property details";
    const parsed = resolveAppraisalInput(listing);
    if (product === "sales") {
      return !hasStaleAppraisal(listing, "sales") && parsed.salesComps?.length && hasSalesAppraisalComps(parsed)
        ? "Confirm & review sales" : "Confirm & find sales";
    }
    return !hasStaleAppraisal(listing, "lease") && parsed.rentalComps?.length && hasLeaseAppraisalComps(parsed)
      ? "Confirm & review rent" : "Confirm & find rentals";
  }
  const back = product === "str" ? "/short-term-rentals" : `/appraisals/${product === "lease" ? "rental" : "sales"}`;
  return <div data-theme="staypack-workspace" className="space-y-6 text-base-content">
    <Link href={back} className="inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft className="size-4" aria-hidden="true" />{appraisalKindLabels[product]} appraisals</Link>
    <header><h1 className="font-display text-3xl">Create {appraisalKindLabels[product].toLowerCase()} appraisal</h1><p className="mt-3 text-base-content/65">Choose your property, then review the evidence and prepare your proposal.</p></header>
    {(product === "str" || initialRecipient.mode === "named") && <fieldset disabled={creating} className="min-w-0"><ClientPicker value={recipient} onChange={setRecipient} errors={clientErrors} initiallyOpen={initialRecipient.mode === "named" && !initialRecipient.name} /></fieldset>}
    <PropertyStartFlow appraisalKind={product === "str" ? undefined : product} busy={creating} initialListing={initialListing} storageKey={storageKey} minimumPhotos={0} continueLabel={product !== "str" ? appraisalAction : "Create appraisal"} onContinue={create} />
  </div>;
}
