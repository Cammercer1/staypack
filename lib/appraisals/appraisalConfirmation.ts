import type { Listing } from "@/lib/types";

// Only the creating tab can start a search. A copied editor URL, a refresh or
// a later visit to an unfinished draft must never authorise another lookup.
const key = "staypack:appraisal-confirmation";
type Confirmation = { reportId: string; listingId: string; updatedAt: string; expiresAt: number };
let pending: Confirmation | null = null;

export function confirmAppraisal(reportId: string, listing: Listing) {
  pending = { reportId, listingId: listing.id, updatedAt: listing.updated_at, expiresAt: Date.now() + 120_000 };
  try { sessionStorage.setItem(key, JSON.stringify(pending)); } catch { /* In-memory navigation still works. */ }
}

export function takeAppraisalConfirmation(reportId: string, listing: Listing) {
  let confirmation = pending;
  try {
    confirmation ??= JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch { /* Storage is optional. */ }
  if (!confirmation || confirmation.reportId !== reportId) return false;
  pending = null;
  try { sessionStorage.removeItem(key); } catch { /* Storage is optional. */ }
  return confirmation.listingId === listing.id && confirmation.updatedAt === listing.updated_at && confirmation.expiresAt > Date.now();
}
