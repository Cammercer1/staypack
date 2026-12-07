"use client";
import Link from "next/link";
export function CreateLeaseAppraisalButton({ listingId, label = "Create rental appraisal" }: { listingId: string; label?: string }) {
  return <Link className="du-btn du-btn-sm min-h-10" href={`/appraisals/new?kind=lease&listing_id=${listingId}`}>{label}</Link>;
}
