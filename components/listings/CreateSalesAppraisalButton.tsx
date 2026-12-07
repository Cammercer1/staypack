"use client";
import Link from "next/link";
export function CreateSalesAppraisalButton({ listingId, label = "Create sales appraisal" }: { listingId: string; label?: string }) {
  return <Link className="du-btn du-btn-sm min-h-10" href={`/appraisals/new?kind=sales&listing_id=${listingId}`}>{label}</Link>;
}
