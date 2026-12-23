"use client";
import { GuideReview } from "@/components/appraisals/GuideReview";
import { UnsavedListingGuard } from "@/components/listings/UnsavedListingGuard";
import { AppraisalDataToolbar } from "@/components/appraisals/AppraisalDataToolbar";
import { AppraisalStepPanel, AppraisalStepTabs } from "@/components/appraisals/AppraisalStepTabs";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { streetOnly } from "@/lib/listings/addressSearch";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { ComparableFilters } from "@/components/appraisals/ComparableFilters";
import { UsComparableDetails, UsComparableSearchSummary } from "@/components/appraisals/UsComparableDetails";
import { avmPriceSuggestion, validPriceBand } from "@/lib/listings/pricing";
import { appraisalGuideCopy, rentalGuideComparison } from "@/lib/copy/appraisalGuideCopy";

import { SuburbSnapshot } from "@/components/appraisals/SuburbSnapshot";
import { suburbInsights } from "@/lib/appraisals/suburbInsights";
import { resolveAppraisalInput, appraisalInputError, hasStaleAppraisal } from "@/lib/appraisals/resolveAppraisalInput";

import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import Image from "next/image";
import { Check, House, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  hasLeaseAppraisalComps,
  MAX_LEASE_APPRAISAL_FEATURED_COMPS,
  defaultSelectedCompListingIds,
  orderLeaseAppraisalCompPool,
  canonicalRentalCompSelection,
} from "@/lib/lease-appraisal/leaseAppraisalData";
import { rentalCompListingId } from "@/lib/lease-appraisal/rentalCompIds";
import { marketForCountry, rentForPeriod, rentFromPeriod, rentRange } from "@/lib/property-market";
import {
  countSameSuburbComps,
  rentalCompSelectionTier,
  rentalRankingInput,
} from "@/lib/rental/rankRentalCompsForSubject";
import { median } from "@/lib/domain-avm/appraisalEvidence";
import { rentalEvidenceSummary, rentalFactsLabel } from "@/lib/lease-appraisal/rentalEvidenceSummary";
import { resolveRentalCompPropertyType } from "@/lib/rental/resolveRentalCompPropertyType";
import { resolveRentSubjectPropertyType } from "@/lib/rental/resolveRentSubjectPropertyType";
import { cn } from "@/lib/utils";
import type { LeaseAppraisalJob, Listing } from "@/lib/types";

import type { AppraisalStepHandle, AppraisalStepSaveResult } from "@/components/appraisals/appraisalStepHandle";

const POLL_INTERVAL_MS = 2000;

function enteredAmount(value: string) {
  return value.trim() ? Number(value) : null;
}

type Props = {
  ref?: Ref<AppraisalStepHandle>;
  appraisalEndpoint?: string;
  searchRequested?: boolean;
  onSearchHandled?: (requested: false) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  listing: Listing;
  activeJob?: LeaseAppraisalJob | null;
  compsPrefetching?: boolean;
  onListingChange: (listing: Listing) => void;
  onJobChange?: (job: LeaseAppraisalJob | null) => void;
  onContinue: (listing?: Listing) => void;
  onReviewProperty?: () => void;
  continueLabel?: string;
};

type ApiError = {
  error?: string;
};

export function LeaseAppraisalDataStep({
  ref,
  appraisalEndpoint,
  searchRequested,
  onSearchHandled,
  onDirtyChange,
  listing,
  activeJob = null,
  compsPrefetching = false,
  onListingChange,
  onJobChange,
  onContinue,
  onReviewProperty,
  continueLabel,
  onBusyChange,
}: Props) {
  const endpoint = appraisalEndpoint ?? `/api/listings/${listing.id}/lease-appraisal`;
  const market = useMemo(() => marketForCountry(listing.country), [listing.country]);
  const localRent = useCallback((value?: number) => value == null ? "" : String(Number(rentForPeriod(value, market).toFixed(6))), [market]);
  const parsed = useMemo(() => resolveAppraisalInput(listing), [listing]);
  const pool = useMemo(
    () => (parsed ? orderLeaseAppraisalCompPool(parsed) : []),
    [parsed],
  );
  const appraisal = parsed?.rentalAppraisal;
  const subjectPropertyType = parsed
    ? resolveRentSubjectPropertyType(parsed)
    : listing.property_type ?? undefined;
  const jobProcessing =
    activeJob?.status === "pending" || activeJob?.status === "processing";
  const jobFailed = activeJob?.status === "failed";

  const priceEdited = useRef(false); // Protect in-progress input during polling only.
  const selectionEdited = useRef(false);
  const estimate = avmPriceSuggestion(listing, "lease");
  const hasPriceOverride = Boolean(listing.appraisal_overrides_json?.lease);
  const evidenceHeading = useRef<HTMLHeadingElement>(null);
  function reviewComparables() {
    setQuery("");
    setSelectedOnly(false);
    setSection("comparables");
    requestAnimationFrame(() => {
      evidenceHeading.current?.focus({ preventScroll: true });
      evidenceHeading.current?.scrollIntoView?.({ block: "center" });
    });
  }
  const [section, setSection] = useState("estimate");
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView?.({ block: "center" });
      errorRef.current?.focus({ preventScroll: true });
    }
  }, [error]);
  const [query, setQuery] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(Boolean(appraisalEndpoint));
  const [replacementId, setReplacementId] = useState<string | null>(null);
  const [lastSwap, setLastSwap] = useState<string[] | null>(null);
  const [fetching, setFetching] = useState(false);
  const requestingComps = useRef(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const pollErrorShownRef = useRef(false);
  const jobCompletionToastRef = useRef<string | null>(null);
  const [weeklyMin, setWeeklyMin] = useState<string>(
    () => localRent(appraisal?.weeklyMin),
  );
  const [weeklyMax, setWeeklyMax] = useState<string>(
    () => localRent(appraisal?.weeklyMax),
  );
  const [weeklyMid, setWeeklyMid] = useState<string>(
    () => localRent(appraisal?.weeklyMidpoint),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (appraisal?.selectedCompListingIds?.length) {
      return canonicalRentalCompSelection(parsed, appraisal.selectedCompListingIds);
    }
    if (parsed) {
      return defaultSelectedCompListingIds(parsed);
    }
    return [];
  });

  const enteredAmounts = [weeklyMin, weeklyMax, weeklyMid].map(enteredAmount);
  const savedAmounts = [appraisal?.weeklyMin, appraisal?.weeklyMax, appraisal?.weeklyMidpoint].map(localRent);
  const changed = (amounts: (number | null)[]) => savedAmounts.some((saved, index) => enteredAmount(saved) !== amounts[index]);
  const priceChanged = changed(enteredAmounts);
  const evidenceDirty = priceChanged
    || JSON.stringify(selectedIds) !== JSON.stringify(appraisal?.selectedCompListingIds?.length ? canonicalRentalCompSelection(parsed, appraisal.selectedCompListingIds) : defaultSelectedCompListingIds(parsed));
  useEffect(() => { onDirtyChange?.(evidenceDirty); }, [evidenceDirty, onDirtyChange]);

  /* eslint-disable react-hooks/set-state-in-effect -- sync editable fields when job polling refreshes the listing. */
  useEffect(() => {
    if (!priceEdited.current) {
      setWeeklyMin(localRent(appraisal?.weeklyMin));
      setWeeklyMax(localRent(appraisal?.weeklyMax));
      setWeeklyMid(localRent(appraisal?.weeklyMidpoint));
    }
    setReplacementId(null);
    setLastSwap(null);
    if (selectionEdited.current) {
      const availableIds = new Set(pool.map(rentalCompListingId));
      setSelectedIds(current => current.filter(id => availableIds.has(id)));
    } else if (appraisal?.selectedCompListingIds?.length) {
      setSelectedIds(canonicalRentalCompSelection(parsed, appraisal.selectedCompListingIds));
    } else if (parsed && pool.length > 0) {
      setSelectedIds(defaultSelectedCompListingIds(parsed));
    }
  }, [listing.updated_at, appraisal, parsed, pool, localRent]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const compRows = useMemo(
    () =>
      pool.map((comp, index) => ({
        comp,
        id: rentalCompListingId(comp, index),
        tier: rentalCompSelectionTier(comp, subjectPropertyType),
      })),
    [pool, subjectPropertyType],
  );
  const showSelected = selectedOnly && (!appraisalEndpoint || selectedIds.length > 0);
  const replacement = compRows.find(row => row.id === replacementId);
  const ranking = rentalRankingInput(parsed);
  const localCount = countSameSuburbComps(pool, parsed.suburb);
  const visibleCompRows = compRows.filter(({ comp, id }) =>
    (!showSelected || selectedIds.includes(id)) &&
    `${comp.address} ${comp.suburb ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const exactCompRows = visibleCompRows.filter((row) => row.tier === "exact");
  const fallbackCompRows = visibleCompRows.filter(
    (row) => row.tier === "upper_band_unit_fallback",
  );
  const otherCompRows = visibleCompRows.filter((row) => row.tier === "other");
  const discovery = appraisal?.discovery;
  const guideCopy = appraisalGuideCopy("lease", listing, parsed);
  const selectedRents = compRows.filter(row => selectedIds.includes(row.id) && row.tier === "exact").map(row => row.comp.weeklyRent);
  const selectedMedian = market.country === "AU" && selectedRents.length >= 4 ? median(selectedRents) : null;
  const subjectFacts = rentalFactsLabel(ranking);
  const guideMin = weeklyMin.trim() ? rentFromPeriod(Number(weeklyMin), market) : null;
  const guideMax = weeklyMax.trim() ? rentFromPeriod(Number(weeklyMax), market) : null;
  const guideComparison = rentalGuideComparison(guideMin, guideMax, selectedRents);
  const outsideCount = selectedRents.filter(rent => guideMin != null && guideMax != null && (rent < guideMin || rent > guideMax)).length;

  const rentSummary = useMemo(() => {
    const min = Number(weeklyMin);
    const max = Number(weeklyMax);
    if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max > 0) {
      return rentRange(rentFromPeriod(min, market), rentFromPeriod(max, market), market);
    }
    const mid = Number(weeklyMid);
    if (Number.isFinite(mid) && mid > 0) {
      return rentRange(rentFromPeriod(mid, market), rentFromPeriod(mid, market), market);
    }
    return null;
  }, [weeklyMin, weeklyMax, weeklyMid, market]);

  const inputError = appraisalInputError(listing);
  const staleEvidence = hasStaleAppraisal(listing, "lease");
  const compsReady = hasLeaseAppraisalComps(parsed) && (!appraisalEndpoint || pool.length > 0);
  const noCompsFound = activeJob?.status === "completed" && !compsReady && !staleEvidence && !inputError;
  const initialCompsProcessing = jobProcessing && !compsReady;
  const refreshingComps = jobProcessing && compsReady;
  const missingGuide = appraisalEndpoint && enteredAmounts[2] == null && (enteredAmounts[0] == null || enteredAmounts[1] == null);
  const estimateError = missingGuide ? "Enter a rent range or a midpoint before reviewing the proposal."
    : enteredAmounts.some(value => value != null && (!Number.isFinite(value) || value <= 0))
    ? "Enter amounts greater than zero."
    : !validPriceBand(enteredAmounts[0], enteredAmounts[1], enteredAmounts[2]) ? "Minimum must not exceed maximum, and midpoint must be within the range." : null;
  const canContinue = compsReady && selectedIds.length > 0 && !estimateError && (!appraisalEndpoint || (!staleEvidence && !inputError));
  const handleSearch = useEffectEvent(() => {
    onSearchHandled?.(false);
    if (!jobProcessing && !inputError && (!compsReady || staleEvidence)) void fetchComps({ silent: true });
  });
  useEffect(() => {
    if (searchRequested) handleSearch();
  }, [searchRequested]);

  const manualMidpoint = useRef(hasPriceOverride && appraisal?.weeklyMidpoint != null);
  function editBound(bound: "min" | "max", value: string) {
    if (bound === "min") setWeeklyMin(value);
    else setWeeklyMax(value);
    const low = enteredAmount(bound === "min" ? value : weeklyMin);
    const high = enteredAmount(bound === "max" ? value : weeklyMax);
    let mid = weeklyMid;
    if (appraisalEndpoint && !manualMidpoint.current && low != null && high != null && low > 0 && high >= low) {
      // Restoring the bounds must also restore non-centred and rounded suggestions.
      const restored = low === enteredAmount(savedAmounts[0]) && high === enteredAmount(savedAmounts[1]);
      mid = restored ? savedAmounts[2] : String(Math.round((low + high) / 2));
      setWeeklyMid(mid);
    }
    priceEdited.current = changed([low, high, enteredAmount(mid)]);
  }
  function editMidpoint(value: string) {
    priceEdited.current = changed([enteredAmounts[0], enteredAmounts[1], enteredAmount(value)]);
    manualMidpoint.current = Boolean(value) && (priceEdited.current || hasPriceOverride);
    setWeeklyMid(value);
  }
  const invalidField = enteredAmounts.findIndex(amount => amount != null && (!Number.isFinite(amount) || amount <= 0));
  const invalidId = invalidField >= 0 ? ["weekly-min", "weekly-max", "weekly-mid"][invalidField]
    : Number(weeklyMin) > Number(weeklyMax) && weeklyMax ? "weekly-min" : "weekly-mid";
  const refreshNeeded = !compsReady || staleEvidence;

  useEffect(() => {
    if (!jobProcessing || !activeJob?.id) {
      return;
    }

    const jobId = activeJob.id;
    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | null = null;
    let polling = false;

    async function pollListing() {
      if (polling) return;
      polling = true;
      try {
        const response = await fetch(
          `${endpoint}/jobs/${jobId}`,
          { cache: "no-store" },
        );
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? "Unable to refresh appraisal data");
        }

        const nextJob = payload.job as LeaseAppraisalJob | undefined;
        const nextListing = payload.listing as Listing | undefined;
        if (!cancelled && nextJob) {
          if (pollErrorShownRef.current) {
            pollErrorShownRef.current = false;
            setError("");
          }
          onJobChange?.(nextJob);
        }
        if (!cancelled && nextListing) {
          onListingChange(nextListing);
        }
        if (!cancelled && nextJob) {
          if (nextJob.status === "completed" || nextJob.status === "failed") {
            if (interval) {
              clearInterval(interval);
            }
            if (jobCompletionToastRef.current !== nextJob.id) {
              jobCompletionToastRef.current = nextJob.id;
              if (nextJob.status === "completed") {
                if (appraisalEndpoint) return; // The results and empty state are announced inline.
                if (nextListing && hasLeaseAppraisalComps(resolveAppraisalInput(nextListing))) {
                  toast.success("Rental comps updated");
                } else {
                  toast.info("Search completed without suitable comparables");
                }
              } else {
                const message = nextJob.error_message ?? "Rental comparables failed to update. Try the search again.";
                setError(message);
                if (!appraisalEndpoint) toast.error(message);
              }
            }
          }
        }
      } catch (error) {
        if (!cancelled && !pollErrorShownRef.current) {
          pollErrorShownRef.current = true;
          const message = error instanceof Error ? error.message : "Unable to refresh appraisal data";
          setError(message);
          if (!appraisalEndpoint) toast.error(message);
        }
      } finally { polling = false; }
    }

    void pollListing();
    interval = setInterval(() => {
      void pollListing();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [
    activeJob?.id,
    appraisalEndpoint,
    listing.id,
    endpoint,
    jobProcessing,
    onJobChange,
    onListingChange,
  ]);

  function toggleComp(id: string) {
    setError("");
    if (selectedIds.includes(id)) {
      selectionEdited.current = true;
      setSelectedIds(selectedIds.filter(item => item !== id));
    } else if (selectedIds.length >= MAX_LEASE_APPRAISAL_FEATURED_COMPS) {
      if (appraisalEndpoint) return setReplacementId(id);
      setError(`Select up to ${MAX_LEASE_APPRAISAL_FEATURED_COMPS} comparables. Remove one before choosing another.`);
    } else {
      selectionEdited.current = true;
      setSelectedIds([...selectedIds, id]);
    }
    setLastSwap(null);
  }

  async function fetchComps(options?: { silent?: boolean }) {
    if (requestingComps.current || savingRef.current || jobProcessing || compsPrefetching || inputError) return;
    requestingComps.current = true;
    pollErrorShownRef.current = false;
    setError("");
    setFetching(true);
    try {
      const response = await fetch(`${endpoint}/enrich`, {
        method: "POST",
        ...(appraisalEndpoint ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expected_updated_at: listing.updated_at }) } : {}),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to fetch rental comps");
      }
      if (payload.listing) {
        onListingChange(payload.listing as Listing);
      }
      if (payload.job) {
        onJobChange?.(payload.job as LeaseAppraisalJob);
      }
      if (!appraisalEndpoint && !options?.silent) {
        toast.success(
          response.status === 202
            ? "Rental comps are updating in the background"
            : "Rental comps updated",
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to fetch rental comparables";
      setError(message);
      if (!appraisalEndpoint) toast.error(message);
    } finally {
      requestingComps.current = false;
      setFetching(false);
    }
  }

  async function resetPrice() {
    if (savingRef.current) return;
    savingRef.current = true;
    setError("");
    setSaving(true);
    try {
      const response = await fetch(`${endpoint}/data`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reset_price: true, ...(appraisalEndpoint ? { expected_updated_at: listing.updated_at } : {}) }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.listing) throw new Error(payload.error ?? "Unable to reset appraisal");
      manualMidpoint.current = false;
      priceEdited.current = false;
      onListingChange(payload.listing);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to reset appraisal";
      setError(message);
      if (!appraisalEndpoint) toast.error(message);
    } finally { savingRef.current = false; setSaving(false); }
  }

  useEffect(() => {
    onBusyChange?.(saving || (Boolean(appraisalEndpoint) && fetching));
    return () => onBusyChange?.(false);
  }, [saving, fetching, appraisalEndpoint, onBusyChange]);

  useImperativeHandle(ref, () => ({ savePendingEdits: () => saveData(true) }));

  async function saveData(onlyIfDirty = false, continueAfterSave = false): Promise<AppraisalStepSaveResult> {
    if (savingRef.current) return "failed";
    if (onlyIfDirty && !evidenceDirty) return "unchanged";
    if (estimateError) {
      setSection("estimate");
      setError(estimateError);
      return "failed";
    }
    if (!canContinue) {
      setSection("comparables");
      setError("Choose at least one comparable before continuing.");
      return "failed";
    }

    savingRef.current = true;
    setError("");
    setSaving(true);
    try {
      const response = await fetch(
        `${endpoint}/data`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(appraisalEndpoint ? { expected_updated_at: listing.updated_at } : {}),
            ...(priceChanged ? {
              weekly_min: (weeklyMin.trim() ? rentFromPeriod(Number(weeklyMin), market) : null),
              weekly_max: (weeklyMax.trim() ? rentFromPeriod(Number(weeklyMax), market) : null),
              weekly_midpoint: (weeklyMid.trim() ? rentFromPeriod(Number(weeklyMid), market) : null),
            } : {}),
            selected_comp_listing_ids: selectedIds,
          }),
        },
      );
      const payload = (await response.json()) as ApiError & { listing?: Listing };
      if (!response.ok || !payload.listing) {
        throw new Error(payload.error ?? "Unable to save appraisal data");
      }
      selectionEdited.current = false;
      if (payload.listing) {
        onListingChange(payload.listing);
      }
      priceEdited.current = false;
      if (!appraisalEndpoint) toast.success("Appraisal data saved");
      if (continueAfterSave) onContinue(payload.listing);
      return "saved";
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save appraisal data";
      setError(message);
      if (!appraisalEndpoint) toast.error(message);
      return "failed";
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function saveAndContinue() {
    await saveData(false, true);
  }

  const loading = fetching || saving;
  const fetchingComps = compsPrefetching || fetching || initialCompsProcessing;

  const rentPeriod = market.rentPeriod === "month" ? "Monthly" : "Weekly";
  const currency = market.country === "US" ? "USD" : "$";
  const age = estimate?.date ? differenceInCalendarDays(new Date(), parseISO(estimate.date)) : null;
  const estimateDate = age != null && age >= 0
    ? age === 0 ? "Today" : age === 1 ? "Yesterday" : age + " days ago"
    : estimate?.date;
  const advisory = estimate?.confidence === "low" || (age != null && age > 90);
  const estimatePanel = (
          <div className="@container/rent min-w-0 space-y-5 rounded-2xl border border-base-300 bg-base-100 p-5 sm:p-6">
            <div className="space-y-2 text-sm">
              <h3 className="text-lg font-semibold">{hasPriceOverride || priceChanged ? "Your" : "StayPack"} {rentPeriod.toLowerCase()} rent</h3>
              <p className="leading-relaxed text-base-content/70">{priceChanged ? "The rental guide uses your entered figures." : guideCopy.description} {appraisalEndpoint ? "Changing rentals keeps your figures." : "Selecting comparables changes the evidence included, not your guide."}</p>
              {estimate && <p className="rounded-xl bg-base-200/60 px-3 py-2.5 text-xs leading-relaxed text-base-content/75">
              <SuburbSnapshot view="editor" kind="lease" insights={suburbInsights(parsed)} />
                Starting estimate {estimate.display}{estimateDate && <time dateTime={estimate.date}> · {estimateDate}</time>}{estimate.confidence && " · " + estimate.confidence + " confidence"}
                {advisory && !estimateError && <span className="block font-medium">Check against recent local rentals before relying on this estimate.</span>}
              </p>}
              {hasPriceOverride && <button type="button" className="du-btn du-btn-sm min-h-11 h-auto w-full py-2 text-wrap sm:w-auto" disabled={loading || refreshingComps} onClick={resetPrice}>Use latest suggested appraisal</button>}
            </div>

            <div className={cn(
              "grid min-w-0 items-end gap-3",
              market.country === "US" ? "@min-[31rem]/rent:grid-cols-3" : "@min-[19rem]/rent:grid-cols-3",
            )}>
              <div className="min-w-0 space-y-2">
                <label className="block text-sm font-medium capitalize" htmlFor="weekly-min"><span className="sr-only">{rentPeriod} </span>min ({currency})</label>
                <input
                  className="du-input du-input-sm min-h-12 w-full min-w-0 text-base font-medium tabular-nums"
                  inputMode="decimal"
                  id="weekly-min"
                  aria-invalid={Boolean(estimateError && invalidId === "weekly-min")}
                  aria-describedby={estimateError && appraisalEndpoint ? "rental-range-error" : undefined}
                  type="number"
                  min={0}
                  value={weeklyMin}
                  onChange={(e) => { editBound("min", e.target.value); }}
                />
              </div>
              <div className="min-w-0 space-y-2">
                <label className="block text-sm font-medium capitalize" htmlFor="weekly-max"><span className="sr-only">{rentPeriod} </span>max ({currency})</label>
                <input
                  className="du-input du-input-sm min-h-12 w-full min-w-0 text-base font-medium tabular-nums"
                  inputMode="decimal"
                  id="weekly-max"
                  aria-invalid={Boolean(estimateError && invalidId === "weekly-max")}
                  aria-describedby={estimateError && appraisalEndpoint ? "rental-range-error" : undefined}
                  type="number"
                  min={0}
                  value={weeklyMax}
                  onChange={(e) => { editBound("max", e.target.value); }}
                />
              </div>
              <div className="min-w-0 space-y-2">
                <label className="block text-sm font-medium capitalize" htmlFor="weekly-mid"><span className="sr-only">{rentPeriod} </span>midpoint ({currency})</label>
                <input
                  className="du-input du-input-sm min-h-12 w-full min-w-0 text-base font-medium tabular-nums"
                  inputMode="decimal"
                  id="weekly-mid"
                  aria-invalid={Boolean(estimateError && invalidId === "weekly-mid")}
                  aria-describedby={estimateError && appraisalEndpoint ? "rental-range-error" : undefined}
                  type="number"
                  min={0}
                  value={weeklyMid}
                  onChange={(e) => editMidpoint(e.target.value)}
                />
              </div>
            </div>
            {appraisalEndpoint && estimateError && <p id="rental-range-error" role="alert" className="text-sm text-error">{estimateError}</p>}
            {appraisalEndpoint && !estimateError && <p className="text-xs text-base-content/70">Changing the range updates the midpoint until you enter your own.</p>}
            {!estimateError && rentSummary ? (
              <p className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-base-200/60 px-4 py-3 text-sm text-base-content/65">
                Guide range: <span className="text-lg font-semibold tabular-nums text-base-content">{rentSummary}</span>
              </p>
            ) : null}
            {!estimateError && appraisal?.assessment ? (
              <GuideReview kind="lease" assessment={appraisal.assessment} amounts={enteredAmounts}
                custom={hasPriceOverride || priceChanged} onReview={reviewComparables} />
            ) : !estimateError && (guideComparison ? (
              <p role="status" className="du-alert du-alert-warning text-left text-sm">The guide is {guideComparison} all selected matching advertised rents. Check condition, size and inclusions.</p>
            ) : selectedRents.length >= 3 && outsideCount > selectedRents.length / 2 ? (
              <p role="status" className="du-alert du-alert-warning text-left text-sm">{outsideCount} of {selectedRents.length} matching asking rents fall outside your guide. Check condition, size and inclusions.</p>
            ) : null)}
          </div>
  );
  const comparablesPanel = (<>
          <div className="rounded-2xl border border-base-300 bg-base-100 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">Comparable rentals</p>
              {refreshingComps ? (
                <span className="du-badge du-badge-sm du-badge-ghost">Refreshing</span>
              ) : compsReady ? (
                <span role="status" className="du-badge du-badge-sm du-badge-success">Ready</span>
              ) : jobProcessing ? (
                <span className="du-badge du-badge-sm du-badge-ghost">Fetching</span>
              ) : jobFailed ? (
                <span className="du-badge du-badge-sm du-badge-error">Failed</span>
              ) : (
                <span className="du-badge du-badge-sm du-badge-outline">{noCompsFound ? "No matches" : "Required"}</span>
              )}
            </div>

            <button
              type="button"
              className={cn("du-btn du-btn-sm min-h-11 w-full sm:w-auto", appraisalEndpoint && refreshNeeded && "du-btn-primary")}
              onClick={() => void fetchComps()}
              disabled={loading || compsPrefetching || jobProcessing || Boolean(inputError)}
            >
              {compsPrefetching || fetching || jobProcessing ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Finding comparables…
                </>
              ) : compsReady ? (
                "Refresh comparables"
              ) : (
                appraisalEndpoint ? "Find comparables" : "Find comparable rentals"
              )}
            </button>
            </div>
            {refreshingComps ? (
              <p role="status" className="mt-3 text-sm leading-relaxed text-base-content/65">
                Updating comparables. {hasPriceOverride || priceChanged
                  ? "Your entered figures will stay the same."
                  : "New evidence may change the suggested rent."}
              </p>
            ) : jobProcessing ? (
              <p role="status" className="mt-3 text-sm leading-relaxed text-base-content/65">
                Finding comparables. This may take a few minutes.{appraisalEndpoint && " Your draft is saved. You can reopen it from Rental appraisals."}
              </p>
            ) : noCompsFound ? (
              <div className="mt-3 space-y-2">
                <p role="status" className="text-sm leading-relaxed text-base-content/65">No suitable rentals found. Check the property details, then try again.</p>
                {onReviewProperty && <button type="button" className="du-btn du-btn-sm min-h-11" onClick={onReviewProperty}>Review property details</button>}
              </div>
            ) : null}
          </div>

          {(!appraisalEndpoint || compsReady) && <div className="space-y-5 rounded-2xl border border-base-300 bg-base-100 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 ref={evidenceHeading} tabIndex={-1} className="text-lg font-semibold">Featured comparables</h3>
              <span className="text-sm tabular-nums text-base-content/70">{selectedIds.length} of {MAX_LEASE_APPRAISAL_FEATURED_COMPS} selected</span>
            </div>
            <UsComparableSearchSummary search={appraisal?.usSearch} />
            {market.country !== "US" && pool.length > 0 && <div className="space-y-1 text-sm text-base-content/75">
              <p>{parsed.suburb ? <>{localCount} in {parsed.suburb}{pool.length > localCount && " · " + (pool.length - localCount) + " in other suburbs"}</> : <>{pool.length} candidates</>}</p>
              {subjectFacts && <p>This property · {subjectFacts}</p>}
              {selectedMedian != null && <p>Selected median asking rent · {rentRange(selectedMedian, selectedMedian, market)}</p>}
              {discovery && !discovery.targetMet && <p>Local evidence is limited. Check the nearby properties carefully.</p>}
              {discovery && discovery.poolCount > pool.length && <details>
                <summary className="w-fit cursor-pointer py-2 font-medium">Search details</summary>
                Ranked {discovery.poolCount} candidates and kept {pool.length} for review.
              </details>}
            </div>}

            {compRows.some((row) => row.tier === "upper_band_unit_fallback") ? (
              <div role="status" className="du-alert du-alert-warning block text-left text-sm">
                <p className="font-medium">
                  {compRows.filter((row) => row.tier === "exact").length} exact {formatPropertyType(subjectPropertyType).toLowerCase()} {compRows.filter((row) => row.tier === "exact").length === 1 ? "match" : "matches"}
                </p>
                <p className="mt-1 text-warning-content/80">
                  The rent estimate uses the exact matches. Upper-band units are
                  available below only to fill the report&apos;s comparable grid and
                  are clearly marked as secondary evidence.
                </p>
              </div>
            ) : null}

            {compRows.length > 0 ? (
              <ComparableFilters
                query={query}
                rental={Boolean(appraisalEndpoint)}
                onQueryChange={value => {
                  if (appraisalEndpoint && value) setSelectedOnly(false);
                  setQuery(value);
                }}
                selectedOnly={showSelected}
                onSelectedOnlyChange={value => {
                  if (appraisalEndpoint) setQuery("");
                  setSelectedOnly(value);
                }}
                totalCount={compRows.length}
                selectedCount={selectedIds.length}
                visibleCount={visibleCompRows.length}
              />
            ) : null}

            {compRows.length === 0 && (!noCompsFound || fetchingComps) && (
              <p role="status" className="rounded-xl border border-dashed border-base-300 bg-base-200/30 p-6 text-center text-sm leading-relaxed text-base-content/65">
                {fetchingComps ? "Searching for comparables… Results will appear here automatically." : "No comparables yet. Fetch comparables to get started."}
              </p>
            )}
            {compRows.length > 0 && (visibleCompRows.length === 0 ? (
              <p role="status" className="rounded-xl border border-dashed border-base-300 bg-base-200/30 p-6 text-center text-sm leading-relaxed text-base-content/65">
                No comparables match this view. Clear the search or browse all comparables.
              </p>
            ) : (
              <div className="space-y-6">
                {[
                  {
                    key: "exact",
                    title: "Best property-type matches",
                    description: "Matching property types to review alongside your guide.",
                    rows: exactCompRows,
                  },
                  {
                    key: "fallback",
                    title: "Upper-band unit alternatives",
                    description:
                      "Secondary options matched on bedrooms and rent level; they do not change the townhouse estimate.",
                    rows: fallbackCompRows,
                  },
                  {
                    key: "other",
                    title: "Nearby alternatives",
                    description:
                      "Broader options are shown only when exact property-type evidence is limited.",
                    rows: otherCompRows,
                  },
                ].map((group) =>
                  group.rows.length > 0 ? (
                    <section key={group.key} className="space-y-3">
                      {group.key !== "exact" && <div>
                        <p className="text-sm font-medium">{group.title}</p>
                        <p className="text-xs text-base-content/65">
                          {group.description}
                        </p>
                      </div>}
                      <ul className="grid gap-2">
                        {group.rows.map(({ comp, id, tier }) => {
                          const selected = selectedIds.includes(id);
                          const propertyType = formatPropertyType(
                            resolveRentalCompPropertyType(comp),
                          );
                          const reason = market.country === "AU"
                            ? rentalEvidenceSummary(comp, ranking, tier === "exact" ? selectedMedian : null) : null;
                          return (
                            <li key={id}>
                              <button
                                type="button"
                                aria-pressed={selected}
                                onClick={() => toggleComp(id)}
                                className={cn(
                                  "du-card du-card-border h-full w-full text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                                  selected
                                    ? "border-primary bg-primary/5"
                                    : "border-base-300 bg-base-100 hover:border-primary/40 hover:bg-base-200/30",
                                )}
                              >
                                <div className="du-card-body grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
                                  <div className="relative hidden size-16 items-center justify-center overflow-hidden rounded-lg bg-base-200 text-base-content/50 sm:flex">
                                    {comp.imageUrl ? <Image src={comp.imageUrl} alt="" fill className="object-cover" sizes="64px" loading={id === visibleCompRows[0]?.id ? "eager" : "lazy"} unoptimized /> : <House size={24} aria-hidden="true" />}
                                  </div>
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm font-semibold">
                                      <span className="min-w-0 break-words">{streetOnly(comp.address, comp.suburb)}</span>
                                      <span className="tabular-nums">{rentRange(comp.weeklyRent, comp.weeklyRent, market)}</span>
                                    </div>
                                    <p className="text-xs text-base-content/75">
                                      {comp.suburb && comp.suburb !== comp.address && comp.suburb + " · "}{propertyType}
                                      {comp.bedrooms != null && " · " + comp.bedrooms + " bed"}
                                      {comp.bathrooms != null && " · " + comp.bathrooms + " bath"}
                                      {comp.carSpaces != null && " · " + comp.carSpaces + " car"}
                                    </p>
                                    {tier !== "exact" && <p className="text-xs font-medium">{tier === "upper_band_unit_fallback" ? "Secondary fallback" : "Nearby fallback"}</p>}
                                    {reason && <p className="text-xs font-medium text-base-content/80">{reason}</p>}
                                    <UsComparableDetails match={comp.usMatch} floorAreaSqm={comp.floorAreaSqm} />
                                  </div>
                                  <span className={cn("flex size-6 items-center justify-center rounded-full", selected ? "bg-primary text-primary-content" : "border border-base-300 bg-base-100 text-base-content/70")}>
                                    {selected ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                                    <span className="sr-only">{selected ? "Included in report" : "Select comparable"}</span>
                                  </span>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null,
                )}
              </div>
            ))}
          </div>}
  </>);

  return (
    <div data-theme="staypack-workspace" className="space-y-5 text-base-content">
      <Dialog open={Boolean(replacement)} onOpenChange={open => { if (!open) setReplacementId(null); }}>
        <DialogContent data-theme="staypack-workspace" className="max-h-[90dvh] overflow-y-auto bg-base-100 text-base-content sm:max-w-lg">
          <DialogTitle className="pr-8">Replace which rental?</DialogTitle>
          <DialogDescription className="break-words text-base-content/75">Select a rental to replace with {replacement?.comp.address}. Your rent guide will stay the same.</DialogDescription>
          <div className="space-y-2">
            {compRows.filter(row => selectedIds.includes(row.id)).map(({ id, comp }) => (
              <button type="button" key={id} className="du-btn du-btn-outline h-auto min-h-12 w-full flex-wrap justify-between py-2 text-left" onClick={() => {
                if (!replacement) return;
                selectionEdited.current = true;
                setLastSwap(selectedIds);
                setSelectedIds(selectedIds.map(current => current === id ? replacement.id : current));
                setReplacementId(null);
              }}>
                <span className="min-w-0 break-words text-wrap">{comp.address}</span>
                <span className="tabular-nums">{rentRange(comp.weeklyRent, comp.weeklyRent, market)}</span>
              </button>
            ))}
          </div>
          <button type="button" className="du-btn du-btn-ghost min-h-11" onClick={() => setReplacementId(null)}>Cancel</button>
        </DialogContent>
      </Dialog>
      {appraisalEndpoint && <UnsavedListingGuard dirty={evidenceDirty} description="Your estimate and comparable changes are unsaved." />}
      {!appraisalEndpoint && <AppraisalDataToolbar
        summary={rentSummary}
        selectedCount={selectedIds.length}
        maxSelected={MAX_LEASE_APPRAISAL_FEATURED_COMPS}
        saving={saving}
        disabled={loading || !canContinue}
        guidance={inputError ?? estimateError ?? (staleEvidence ? "Property details changed. Refresh comparables to continue."
          : fetchingComps && !compsReady ? "Finding comparables…"
          : !compsReady ? "Find comparables to support this estimate."
          : selectedIds.length === 0 ? "Choose at least one comparable to continue."
          : "Review the estimate and comparables, then continue.")}
        guidanceAction={loading || inputError ? undefined
          : estimateError ? { label: "Review estimate", onClick: () => setSection("estimate") }
          : fetchingComps || jobProcessing ? undefined
          : staleEvidence || !compsReady ? { label: "Find comparables", onClick: () => { setSection("comparables"); void fetchComps(); } }
          : selectedIds.length === 0 ? { label: "Choose comparables", onClick: () => setSection("comparables") }
          : undefined}
        continueLabel={continueLabel}
        onContinue={saveAndContinue}
      />}
      {error && <p ref={errorRef} role="alert" tabIndex={-1} className="du-alert du-alert-error du-alert-soft text-left text-sm outline-none">{error}</p>}
      {!error && jobFailed && <p role="alert" className="du-alert du-alert-error du-alert-soft text-left text-sm">{activeJob?.error_message ?? "Unable to update comparables. Try the search again."}</p>}
      <fieldset disabled={saving || (Boolean(appraisalEndpoint) && (fetching || jobProcessing))} className="min-w-0 space-y-5">
      {inputError ? <p role="alert" className="du-alert du-alert-error du-alert-soft text-left text-sm">{inputError}</p> : staleEvidence ? <p role="status" className="du-alert du-alert-warning text-left text-sm">Property details changed. Fetch comparables again to update the appraisal.</p> : null}

      {appraisalEndpoint && refreshNeeded ? comparablesPanel : appraisalEndpoint ? (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(20rem,2fr)_minmax(0,3fr)]">
          <div className="min-w-0 lg:sticky lg:top-4">{estimatePanel}</div>
          <div className="min-w-0 space-y-4">{comparablesPanel}</div>
        </div>
      ) : (
        <AppraisalStepTabs label="Evidence sections" value={section} onValueChange={setSection} disabled={loading} tabs={[{ value: "estimate", label: "Rent estimate" }, { value: "comparables", label: "Comparables" }]}>
          <AppraisalStepPanel value="estimate">{estimatePanel}</AppraisalStepPanel>
          <AppraisalStepPanel value="comparables">{comparablesPanel}</AppraisalStepPanel>
        </AppraisalStepTabs>
      )}
      </fieldset>
      {appraisalEndpoint && !refreshNeeded && <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-2 rounded-t-2xl border border-base-300 bg-base-100 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-5px_20px_#00000008]">
        <div aria-live="polite" className="flex w-full flex-wrap items-center justify-between gap-2 text-sm sm:w-auto sm:gap-4">
          <strong className="tabular-nums">{estimateError ? "Check the rent range" : rentSummary ?? "Review rent"}</strong>
          {lastSwap ? <span className="flex items-center gap-2 text-xs">
            Rental replaced
            <button type="button" disabled={loading || jobProcessing} className="du-btn du-btn-sm min-h-11" onClick={() => {
              setSelectedIds(lastSwap);
              setLastSwap(null);
            }}>Undo</button>
          </span> : <span className="text-xs text-base-content/70">{selectedIds.length ? selectedIds.length + " selected" : "Select at least one rental"}</span>}
        </div>
        <button type="button" className="du-btn du-btn-primary min-h-12 w-full sm:w-auto"
          disabled={loading || jobProcessing || (!canContinue && !estimateError)}
          onClick={() => {
            if (estimateError) {
              const field = document.getElementById(invalidId);
              field?.focus({ preventScroll: true });
              field?.scrollIntoView?.({ block: "center" });
            } else void saveAndContinue();
          }}>
          {saving ? "Saving…" : estimateError ? "Review estimate" : continueLabel ?? "Review proposal"}
        </button>
      </div>}
    </div>
  );
}


function formatPropertyType(value?: string) {
  const normalized = value?.trim() || "Property";
  return normalized
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}
