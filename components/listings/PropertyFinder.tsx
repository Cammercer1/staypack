"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Loader2, MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apartmentNumber, candidateUnitConflict, exactAddressCandidate, propertyCandidates } from "@/lib/listings/addressSearch";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import { normalizeAuUnitAddress } from "@/lib/listings/propertyIdentity";
import { parsePropertyAddress } from "@/lib/listings/parsePropertyAddress";
import type { ExistingProperty, PropertyCandidate } from "@/lib/listings/propertyLookupTypes";
import { countryName } from "@/lib/property-market";
import { pastedListingUrl } from "@/lib/us-property/url";
import type { Listing } from "@/lib/types";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { SavedPropertyResults, useSavedProperties } from "./SavedPropertyResults";

type LookupResponse = {
  candidates?: PropertyCandidate[];
  draft?: Listing;
  duplicate?: ExistingProperty;
  message?: string;
  error?: string;
};
export async function listingResponse(response: Response) {
  if (response.redirected)
    throw new Error(
      "Your session has expired. Sign in again. Your draft is kept in this tab.",
    );
  try {
    return await response.json();
  } catch {
    throw new Error("We couldn't complete that request. Please try again.");
  }
}


type LookupRequest =
  | { action: "search"; query: string }
  | { action: "select"; candidate: PropertyCandidate }
  | { action: "import"; url: string };

// The iOS keyboard can pan and shrink the visible area without resizing the
// layout viewport. Only correct a clipped field, never follow manual scrolling.
function useAddressViewport() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    const viewport = window.visualViewport;
    let frame = 0;
    const check = () => {
      if (document.activeElement !== input || window.innerWidth >= 1024) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (document.activeElement !== input) return;
        const { top, height } = input.getBoundingClientRect();
        const y = top - (viewport?.offsetTop ?? 0);
        const visible = viewport?.height ?? window.innerHeight;
        const inset = parseFloat(getComputedStyle(input).scrollMarginTop) || 0;
        if (visible < height || (y >= inset && y + height <= visible - 8)) return;
        // Leave room for the label above and the first result below.
        const target = Math.min(Math.max(inset + 24, (visible - height) / 3), visible - height);
        window.scrollBy({ top: y - target, behavior: "instant" });
      });
    };
    input.addEventListener("focus", check);
    input.addEventListener("input", check);
    viewport?.addEventListener("resize", check);
    window.addEventListener("resize", check);
    return () => {
      cancelAnimationFrame(frame);
      input.removeEventListener("focus", check);
      input.removeEventListener("input", check);
      viewport?.removeEventListener("resize", check);
      window.removeEventListener("resize", check);
    };
  }, []);
  return ref;
}

/** The same agency-scoped search for every creator. The caller owns review,
 * validation and writes. Finding a new address never creates a record. */
export function PropertyFinder({
  country, query, onChange, onSelect, onDraft, onDuplicate, duplicate, onBackToAddress, resume,
}: {
  country: "AU" | "US";
  query: string;
  onChange: (value: string) => void;
  onSelect: (id: string) => void | Promise<void>;
  onDraft: (listing: Listing) => void;
  onDuplicate: (property: ExistingProperty | null) => void;
  duplicate?: ReactNode;
  onBackToAddress?: () => void;
  resume?: { address: string; onClick: () => void };
}) {
  const [differentUnit, setDifferentUnit] = useState<PropertyCandidate | null>(null);
  const [candidates, setCandidates] = useState<PropertyCandidate[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addressResolving, setAddressResolving] = useState(false);
  const addressRef = useAddressViewport();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const protectUnits = country === "AU";
  const pastedUrl = pastedListingUrl(query);
  const showSaved = !onBackToAddress && !pastedUrl && !candidates.length && !busy && !duplicate;
  const saved = useSavedProperties(query, showSaved, protectUnits);
  const { requestedUnit, matchingUnits, otherUnits, needsUnit } = propertyCandidates(query, candidates, protectUnits);
  const searchButton = (
    <Button type="submit" className="min-h-12 gap-2 rounded-xl" disabled={busy || addressResolving || !query.trim()}
      // Closing suggestions on blur can shorten the page and scroll the button away before click.
      onMouseDown={event => event.preventDefault()}>
      {busy ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
      {busy ? "Looking up…" : saved.match ? "Use saved property" : pastedUrl || onBackToAddress ? "Import listing" : "Find property"}
    </Button>
  );
  const savedResults = showSaved && <SavedPropertyResults query={query} options={saved} disabled={addressResolving} onSelect={onSelect} />;

  function change(value: string) {
    onChange(value);
    setCandidates([]);
    onDuplicate(null);
    setMessage(null);
    setError(null);
  }
  async function lookup(body: LookupRequest) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);
    setMessage(null);
    onDuplicate(null);
    try {
      const response = await fetch("/api/listings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, ...body }),
        signal: controller.signal,
      });
      const result: LookupResponse = await listingResponse(response);
      if (controller.signal.aborted) return;
      if (!response.ok)
        throw new Error(
          result.error ||
            "Property lookup failed. Try again or enter the details manually.",
        );
      if (result.candidates && body.action === "search") {
        const match = (country === "AU" || result.candidates.length === 1) && exactAddressCandidate(body.query, result.candidates);
        if (match) {
          setCandidates(result.candidates);
          await lookup({ action: "select", candidate: match });
          return;
        }
      }
      if (protectUnits && body.action === "select" && (result.duplicate || result.draft)) {
        const expected = apartmentNumber(body.candidate.streetAddress);
        const actual = apartmentNumber((result.duplicate ?? result.draft)?.property_address ?? "");
        if (expected !== actual) {
          throw new Error("The returned profile has a different unit number. Search again or enter the details manually.");
        }
      }
      if (result.duplicate) {
        onDuplicate(result.duplicate);
        return;
      }
      if (result.draft) onDraft(result.draft);
      if (result.candidates) setCandidates(result.candidates);
      if (result.message) setMessage(result.message);
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : "Property lookup failed. Please try again.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function manualEntry() {
    pending.current?.abort();
    setBusy(false);
    // Keep the agent's input, even if the only suggestion was a different
    // apartment. Split a complete address so the locality needn't be retyped.
    const entered = onBackToAddress || pastedUrl ? "" : query.trim();
    onDraft(createEmptyListingDraft({
      country: countryName(country),
      ...parsePropertyAddress(protectUnits ? normalizeAuUnitAddress(entered) : entered, country),
    }));
  }
  function propertyOption(candidate: PropertyCandidate, index: number) {
    const unit = apartmentNumber(candidate.streetAddress);
    const different = Boolean(requestedUnit && unit && unit !== requestedUnit);
    const buildingOnly = Boolean((requestedUnit || needsUnit) && !unit);
    const inconsistent = protectUnits && candidateUnitConflict(candidate);
    return (
      <button
        key={candidate.slug ?? candidate.placeId ?? index}
        type="button"
        disabled={busy || buildingOnly || inconsistent}
        onClick={() => {
          if (different) setDifferentUnit(candidate);
          else void lookup({ action: "select", candidate });
        }}
        className="flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left transition-colors hover:bg-muted disabled:opacity-60"
      >
        <span>
          <span className="block text-sm font-medium">{candidate.address}</span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {inconsistent ? "Unit unclear · check the address"
              : buildingOnly ? "Building only · enter a unit number"
              : different ? "Different unit · confirm change"
              : candidate.partialMatch ? "Partial match · confirm the unit and street number"
              : candidate.source === "domain" || candidate.source === "zillow" ? "Property profile available"
              : "Address only · add property details next"}
          </span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0" />
      </button>
    );
  }

  return (
    <section data-theme="staypack-workspace" className="space-y-4 rounded-2xl border border-base-300 bg-base-100 p-4 text-base-content sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="text-lg font-semibold min-[360px]:text-xl">Which property?</h2>
        <Link href="/settings/agency" className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm text-base-content/80 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary">
          <MapPin className="hidden size-4 min-[360px]:block" aria-hidden="true" />
          <span className="sr-only">Agency country, </span>{countryName(country)}
        </Link>
      </div>
      {onBackToAddress && (
        <button type="button" className="du-btn du-btn-sm du-btn-ghost min-h-11" disabled={busy} onClick={onBackToAddress}>
          <ArrowLeft className="size-4" aria-hidden="true" />Find by address
        </button>
      )}
      {resume && (
        <div className="rounded-xl border p-3 text-sm">
          <p>You have a draft for <strong>{resume.address || "a new property"}</strong>. Choosing another property will replace it.</p>
          <Button type="button" variant="link" className="h-auto min-h-11 px-0 pt-2" disabled={busy} onClick={resume.onClick}>
            Continue this draft <ArrowRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      )}
      <form className="space-y-2" onSubmit={event => {
        event.preventDefault();
        if (addressResolving || busy || !query.trim()) return;
        if (saved.match) {
          void onSelect(saved.match.id);
          return;
        }
        setCandidates([]);
        void lookup(pastedUrl || onBackToAddress ? { action: "import", url: pastedUrl ?? query } : { action: "search", query });
      }}>
        <Label htmlFor="new-property-search">{onBackToAddress ? "Listing URL" : "Property address or listing link"}</Label>
        {onBackToAddress ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <Input id="new-property-search" value={query} inputMode="url" required autoComplete="off" disabled={busy}
              onChange={event => change(event.target.value)} placeholder="Paste a property listing URL" />
            {searchButton}
          </div>
        ) : (
          <AddressAutocomplete country={country} protectUnits={protectUnits} action={searchButton} inputRef={addressRef}
            savedMatch={Boolean(saved.match)} appearance="appraisal" savedResults={query.trim() ? savedResults : undefined}
            allowListingUrl id="new-property-search" value={query} disabled={busy}
            onResolvingChange={setAddressResolving} onChange={change}
            onSelect={address => { setCandidates([]); void lookup({ action: "search", query: address }); }} />
        )}
        {!pastedUrl && !saved.match && !candidates.length && !busy && (
          <p className="text-sm leading-5 text-base-content/75">
            {onBackToAddress ? "Paste the full listing link to review the property."
              : country === "US" ? "Include the apartment number or paste a Zillow link." : "Include the unit number, if any."}
          </p>
        )}
      </form>
      {!query.trim() && savedResults}
      {duplicate}
      {error && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-muted p-3 text-sm">{message}</p>}
      {!duplicate && candidates.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            {needsUnit ? "Which unit? Enter the full address above if your unit isn’t listed."
              : !matchingUnits.length ? "No profile for unit " + requestedUnit + ". Check the address or enter the details manually."
              : "Choose the matching property"}
          </p>
          {matchingUnits.map(propertyOption)}
          {otherUnits.length > 0 && <details className="space-y-2">
            <summary className="w-fit cursor-pointer py-3 text-sm font-medium">Other properties ({otherUnits.length})</summary>
            {otherUnits.map(propertyOption)}
          </details>}
          <Dialog open={Boolean(differentUnit)} onOpenChange={open => { if (!open) setDifferentUnit(null); }}>
            <DialogContent data-theme="staypack-workspace">
              <DialogTitle className="pr-8">Change unit {requestedUnit}?</DialogTitle>
              <DialogDescription>Use the photos and details for {differentUnit?.address}?</DialogDescription>
              <button type="button" className="du-btn du-btn-primary min-h-11" onClick={() => {
                if (!differentUnit) return;
                onChange(differentUnit.address);
                setDifferentUnit(null);
                void lookup({ action: "select", candidate: differentUnit });
              }}>Use unit {differentUnit && apartmentNumber(differentUnit.streetAddress)}</button>
              <button type="button" className="du-btn du-btn-ghost min-h-11" onClick={() => setDifferentUnit(null)}>Keep unit {requestedUnit}</button>
            </DialogContent>
          </Dialog>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4 border-t border-base-300 pt-2">
        <Button
          type="button"
          variant="link"
          className="min-h-11 px-0"
          onClick={manualEntry}
        >
          Enter details manually
        </Button>
        {busy && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={() => {
              pending.current?.abort();
              setBusy(false);
            }}
          >
            Cancel lookup
          </Button>
        )}
      </div>
    </section>
  );
}
