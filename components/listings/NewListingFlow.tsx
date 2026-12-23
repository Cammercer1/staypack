"use client";

import { useAgencyCountry } from "@/components/properties/AgencyCountryProvider";
import { countryName } from "@/lib/property-market";
import { pastedListingUrl } from "@/lib/us-property/url";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Loader2, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NewListingReview } from "./NewListingReview";
import { withAppraisalPhotoDefaults } from "@/lib/listings/appraisalPhotos";
import { apartmentNumber, exactAddressCandidate, streetOnly } from "@/lib/listings/addressSearch";
import { SavedAppraisalProperties, useSavedAppraisalProperties } from "./SavedAppraisalProperties";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { UnsavedListingGuard } from "./UnsavedListingGuard";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import {
  newListingFormSchema,
  appraisalListingFormSchema,
  newListingPayload,
  restoreNewListingDraft,
  valuesFromListing,
  type NewListingValues,
} from "@/lib/listings/newListingDraft";
import {
  initialListingAgents,
  type ListingAgentDraft,
} from "@/lib/reports/listingAgents";
import { createListingSchema } from "@/lib/validation/schemas";
import type {
  ExistingProperty,
  PropertyCandidate,
} from "@/lib/listings/propertyLookupTypes";
import type { AgentProfile, Listing } from "@/lib/types";

type LookupResponse = {
  candidates?: PropertyCandidate[];
  draft?: Listing;
  duplicate?: ExistingProperty;
  message?: string;
  error?: string;
};
async function responseJson(response: Response) {
  if (response.redirected)
    throw new Error(
      "Your session has expired. Sign in again; your draft is kept in this tab.",
    );
  try {
    return await response.json();
  } catch {
    throw new Error("We couldn't complete that request. Please try again.");
  }
}

type NewListingFlowProps = {
  agencyAgents?: AgentProfile[];
  storageKey?: string;
  initialQuery?: string;
  onQueryChange?: (query: string) => void;
  appraisalKind?: "lease" | "sales";
  onPropertyCreated?: (listing: Listing) => Promise<void>;
  onSaved?: (listingId: string) => void | Promise<void>;
  includeAgents?: boolean;
};
export function NewListingFlow(props: NewListingFlowProps) {
  const country = useAgencyCountry();
  return <CountryListingFlow key={`${props.storageKey ?? "staypacks:new-listing"}:${country}`} {...props} country={country} />;
}
function CountryListingFlow({
  agencyAgents = [],
  storageKey: storageKeyPrefix = "staypacks:new-listing",
  initialQuery = "",
  onQueryChange,
  onSaved,
  appraisalKind,
  onPropertyCreated,
  includeAgents = true,
  country,
}: NewListingFlowProps & { country: "AU" | "US" }) {
  const router = useRouter();

  const storageKey = `${storageKeyPrefix}:${country}`;
  const [incomingQuery] = useState(() => initialQuery.trim());
  const [step, setStep] = useState<"find" | "review">("find");
  const [mode, setMode] = useState<"address" | "url">("address");
  const [query, setQuery] = useState(incomingQuery);
  const [url, setUrl] = useState("");
  const [draft, setDraft] = useState<Listing | null>(null);
  const [agents, setAgents] = useState<ListingAgentDraft[]>([]);
  const [differentUnit, setDifferentUnit] = useState<PropertyCandidate | null>(null);
  const [candidates, setCandidates] = useState<PropertyCandidate[]>([]);
  const [duplicate, setDuplicate] = useState<ExistingProperty | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addressResolving, setAddressResolving] = useState(false);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const completed = useRef(false);
  const saving = useRef(false);
  const form = useForm<NewListingValues>({
    resolver: zodResolver(appraisalKind ? appraisalListingFormSchema : newListingFormSchema),
    defaultValues: valuesFromListing(createEmptyListingDraft({ country: countryName(country) })),
  });
  const values = useWatch({ control: form.control });
  const { reset } = form;
  const pastedUrl = mode === "address" ? pastedListingUrl(query) : null;
  const rental = appraisalKind === "lease";
  const protectUnits = Boolean(appraisalKind) && country === "AU";
  const requestedUnit = protectUnits && apartmentNumber(query);
  const showSaved = Boolean(appraisalKind && onSaved && ready && step === "find" && mode === "address" && !pastedUrl && !candidates.length && !busy && !duplicate);
  const savedProperties = useSavedAppraisalProperties(query, showSaved, protectUnits);
  const savedMatch = appraisalKind && savedProperties.match;
  const searchButton = (
    <Button type="submit" className={appraisalKind ? "min-h-12 gap-2 rounded-xl" : undefined} disabled={busy || addressResolving}>
      {busy ? (
        <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
      ) : (
        <Search className="size-4" aria-hidden="true" />
      )}
      {busy
        ? "Looking up…"
        : savedMatch ? "Use saved property"
        : mode === "address" && !pastedUrl
          ? "Find property"
          : "Import listing"}
    </Button>
  );
  const savedResults = showSaved && onSaved
    ? <SavedAppraisalProperties query={query} options={savedProperties} disabled={addressResolving} onSelect={onSaved} />
    : undefined;
  const matchingUnits = requestedUnit ? candidates.filter(c => apartmentNumber(c.streetAddress) === requestedUnit) : candidates;
  const otherUnits = requestedUnit ? candidates.filter(c => apartmentNumber(c.streetAddress) !== requestedUnit) : [];
  const needsUnit = protectUnits && !requestedUnit && candidates.some(c => apartmentNumber(c.streetAddress));

  useEffect(() => {
    // Session storage can only be read after hydration, and is scoped to user + agency.
    try {
      const saved = restoreNewListingDraft(sessionStorage.getItem(storageKey));
      if (saved) {
        const newSearch = Boolean(incomingQuery && (incomingQuery !== saved.query || saved.mode !== "address"));
        const restoredQuery = incomingQuery || (rental && saved.mode === "url" ? saved.url : saved.query);
        /* eslint-disable react-hooks/set-state-in-effect */
        setStep(newSearch ? "find" : saved.draft ? saved.step : "find");
        setMode(newSearch || rental ? "address" : saved.mode);
        setQuery(restoredQuery);
        onQueryChange?.(restoredQuery);
        setUrl(saved.url);
        setDraft(appraisalKind && saved.draft && !saved.photosReviewed
          ? withAppraisalPhotoDefaults(saved.draft) : saved.draft);
        setAgents(includeAgents ? saved.agents : []);
        setRestored(!newSearch);
        reset(saved.values);
      }
    } catch {
      setStorageFailed(true);
    }
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => pending.current?.abort();
  }, [storageKey, reset, includeAgents, incomingQuery, onQueryChange, rental, appraisalKind]);

  useEffect(() => {
    if (!ready || completed.current) return;
    try {
      if (draft || query || url)
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            version: 1,
            savedAt: Date.now(),
            step,
            mode,
            query,
            url,
            draft,
            photosReviewed: Boolean(appraisalKind && draft),
            values,
            agents,
          }),
        );
      else sessionStorage.removeItem(storageKey);
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStorageFailed(true);
    }
  }, [ready, storageKey, step, mode, query, url, draft, values, agents, appraisalKind]);

  function startDraft(listing: Listing) {
    setDraft(appraisalKind ? withAppraisalPhotoDefaults(listing, true) : listing);
    reset(valuesFromListing(listing));
    setAgents(includeAgents ? initialListingAgents(listing.scraped_listing_json?.agents) : []);
    setDuplicate(null);
    setError(null);
    setMessage(null);
    setRestored(false);
    setStep("review");
  }
  async function lookup(body: object, selected?: PropertyCandidate) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);
    setMessage(null);
    setDuplicate(null);
    try {
      const response = await fetch("/api/listings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, ...body }),
        signal: controller.signal,
      });
      const result: LookupResponse = await responseJson(response);
      if (controller.signal.aborted) return;
      if (!response.ok)
        throw new Error(
          result.error ||
            "Property lookup failed. Try again or enter the details manually.",
        );
      if (appraisalKind && result.candidates && "query" in body && typeof body.query === "string") {
        const match = (country === "AU" || result.candidates.length === 1) && exactAddressCandidate(body.query, result.candidates);
        if (match) {
          setCandidates(result.candidates);
          await lookup({ action: "select", candidate: match }, match);
          return;
        }
      }
      if (protectUnits && selected && (result.duplicate || result.draft)) {
        const expected = apartmentNumber(selected.streetAddress);
        const actual = apartmentNumber((result.duplicate ?? result.draft)?.property_address ?? "");
        if (expected !== actual) {
          throw new Error("The returned profile has a different unit number. Search again or enter the details manually.");
        }
      }
      if (result.duplicate) {
        setDuplicate(result.duplicate);
        return;
      }
      if (result.draft) startDraft(result.draft);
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
    const candidate = protectUnits ? exactAddressCandidate(query, candidates) : candidates.length === 1 ? candidates[0] : null;
    startDraft(createEmptyListingDraft({
      country: countryName(candidate?.country ?? country),
      property_address: candidate?.streetAddress ?? (mode === "address" && !pastedUrl ? query.trim() : ""),
      suburb: candidate?.suburb ?? null, state: candidate?.state ?? null, postcode: candidate?.postcode ?? null,
    }));
  }
  async function save(formValues: NewListingValues) {
    if (!draft || saving.current || completed.current) return;
    if (protectUnits && draft.scraped_listing_json?.propertyLookup &&
        apartmentNumber(draft.property_address ?? "") !== apartmentNumber(formValues.property_address)) {
      form.setError("property_address", { message: "The unit differs from the imported property. Go back and search for the correct unit to avoid using another home's details." }, { shouldFocus: true });
      return;
    }
    setError(null);
    const listingAgents = includeAgents ? agents : [];
    if (listingAgents.some((agent) => !agent.name.trim())) {
      setError("Enter a name for each agent, or remove the empty agent card.");
      return;
    }
    const parsed = createListingSchema.safeParse(
      newListingPayload(draft, formValues, listingAgents),
    );
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Check the property and agent details.",
      );
      return;
    }
    saving.current = true;
    try {
      const response = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const result = await responseJson(response);
      if (result.duplicate) setDuplicate(result.duplicate);
      if (!response.ok || !result.listing?.id)
        throw new Error(
          result.error ||
            "The listing could not be saved. Your draft is still here.",
        );
      completed.current = true;
      setSaved(true);
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* Saving the listing succeeded even if browser storage is unavailable. */
      }
      if (!appraisalKind) toast.success("Property saved");
      if (result.geocode_warning) toast.message(result.geocode_warning, appraisalKind ? { position: "top-center" } : undefined);
      if (onPropertyCreated) await onPropertyCreated(result.listing);
      else if (onSaved) await onSaved(result.listing.id);
      else {
        router.push(`/listings/${result.listing.id}`);
        router.refresh();
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The listing could not be saved. Please try again.",
      );
    } finally {
      saving.current = false;
    }
  }

  if (!ready)
    return (
      <p className="py-8 text-sm text-muted-foreground">
        Loading your listing draft…
      </p>
    );
  function propertyOption(candidate: PropertyCandidate, index: number) {
    const unit = apartmentNumber(candidate.streetAddress);
    const different = Boolean(requestedUnit && unit && unit !== requestedUnit);
    const buildingOnly = Boolean((requestedUnit || needsUnit) && !unit);
    const inconsistent = protectUnits && apartmentNumber(candidate.address) !== unit;
    return (
      <button
        key={candidate.slug ?? candidate.placeId ?? index}
        type="button"
        disabled={busy || buildingOnly || inconsistent}
        onClick={() => {
          if (different) setDifferentUnit(candidate);
          else void lookup({ action: "select", candidate }, candidate);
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
  const notices = (
    <>
      {duplicate && (
        <div
          role="status"
          className="rounded-xl border bg-muted p-4 text-sm"
        >
          <p className="font-medium">
            This property is already in your library.
          </p>
          <p className="mt-1 text-muted-foreground">
            {streetOnly(duplicate.property_address ?? "", duplicate.suburb)}
            {duplicate.suburb ? `, ${duplicate.suburb}` : ""}
          </p>
          {onSaved ? <button type="button" className="mt-2 inline-flex min-h-11 items-center font-medium underline underline-offset-4" onClick={async () => {
            completed.current = true;
            setSaved(true);
            try { sessionStorage.removeItem(storageKey); } catch { /* Selection still works without storage. */ }
            await onSaved(duplicate.id);
          }}>Use this property</button> : <Link
            className="mt-2 inline-flex font-medium text-primary underline underline-offset-4"
            href={`/listings/${duplicate.id}`}
          >
            Open existing listing
          </Link>}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="rounded-xl bg-muted p-3 text-sm">
          {message}
        </p>
      )}
    </>
  );
  return (
    <div className="mx-auto max-w-4xl space-y-5 lg:mx-0">
      <UnsavedListingGuard dirty={storageFailed && Boolean(draft) && !saved} />
      {!appraisalKind && <div className="flex items-center gap-3 text-sm">
        <span
          className={
            step === "find"
              ? "font-semibold text-primary"
              : "text-muted-foreground"
          }
        >
          1. Find property
        </span>
        <ArrowRight className="h-4 w-4 text-muted-foreground" />
        <span
          className={
            step === "review"
              ? "font-semibold text-primary"
              : "text-muted-foreground"
          }
        >
          2. Review and create
        </span>
      </div>}
      {restored && (
        <p role="status" className="rounded-xl bg-primary/5 px-4 py-3 text-sm">
          Your unfinished listing has been restored. You can continue where you
          left off.
        </p>
      )}
      {storageFailed && (
        <p role="status" className="text-sm text-amber-800">
          Your browser could not keep a draft. Keep this page open until you
          save.
        </p>
      )}
      {step === "find" ? (
        <section className={appraisalKind ? "space-y-4 rounded-2xl border border-base-300 bg-base-100 p-4 sm:p-6" : "space-y-5 rounded-2xl border bg-card p-5 sm:p-7"}>
          {appraisalKind ? (
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <h2 className="text-lg font-semibold min-[360px]:text-xl">Which property?</h2>
              <Link href="/settings/agency" className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm text-base-content/80 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                <MapPin className="hidden size-4 min-[360px]:block" aria-hidden="true" />
                <span className="sr-only">Agency country, </span>{countryName(country)}
              </Link>
            </div>
          ) : (
            <div>
              <h2 className="text-xl font-semibold">Start with an address</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {includeAgents
                  ? "We’ll look for property details, photos and any active listing agents. You can review everything before creating the listing."
                  : "We’ll look for property details and photos. You can review everything before saving the property."}
              </p>
            </div>
          )}
          {appraisalKind && mode === "url" && (
            <button type="button" className="du-btn du-btn-sm du-btn-ghost min-h-11" disabled={busy}
              onClick={() => { setMode("address"); setError(null); setMessage(null); }}>
              <ArrowLeft className="size-4" aria-hidden="true" />Find by address
            </button>
          )}
          {!appraisalKind && <div
            className="inline-flex gap-1 rounded-xl bg-muted p-1"
            aria-label="Property source"
          >
            <Button
              type="button"
              variant={mode === "address" ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={mode === "address"}
              disabled={busy}
              onClick={() => {
                setMode("address");
                setError(null);
                setMessage(null);
              }}
            >
              Find by address
            </Button>
            <Button
              type="button"
              variant={mode === "url" ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={mode === "url"}
              disabled={busy}
              onClick={() => {
                setMode("url");
                setError(null);
                setMessage(null);
              }}
            >
              Import listing URL
            </Button>
          </div>}
          {draft && (!requestedUnit || apartmentNumber(draft.property_address ?? "") === requestedUnit) && (
            <div className="rounded-xl border p-3 text-sm">
              <p>
                You have a draft for{" "}
                <strong>
                  {form.getValues("property_address") || "a new property"}
                </strong>
                . Choosing another property will replace it.
              </p>
              <Button
                type="button"
                variant="link"
                className="h-auto min-h-11 px-0 pt-2"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setDuplicate(null);
                  setMessage(null);
                  setStep("review");
                }}
              >
                Continue this draft <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          )}
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (addressResolving || busy) return;
              if (savedMatch && onSaved) {
                void onSaved(savedMatch.id);
                return;
              }
              setCandidates([]);
              void lookup(
                pastedUrl
                  ? { action: "import", url: pastedUrl, country }
                  : mode === "address"
                  ? { action: "search", query }
                  : { action: "import", url },
              );
            }}
          >
            {!appraisalKind && <p className="mb-4 text-sm text-muted-foreground">Searching {countryName(country)} · <Link href="/settings/agency" className="underline underline-offset-4">Agency country</Link></p>}
            <Label htmlFor="new-property-search">
              {mode === "url" ? "Listing URL" : appraisalKind ? "Property address or listing link" : "Property address"}
            </Label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
              {mode === "address" ? (
                <AddressAutocomplete
                  key={country}
                  country={country}
                  protectUnits={protectUnits}
                  action={appraisalKind ? searchButton : undefined}
                  savedMatch={Boolean(savedMatch)}
                  appearance={appraisalKind ? "appraisal" : "default"}
                  savedResults={query.trim() ? savedResults : undefined}
                  allowListingUrl
                  id="new-property-search"
                  value={query}
                  disabled={busy}
                  onResolvingChange={setAddressResolving}
                  onSelect={(address) => {
                    setCandidates([]);
                    void lookup({ action: "search", query: address });
                  }}
                  onChange={(address) => {
                    setQuery(address);
                    onQueryChange?.(address);
                    setCandidates([]);
                    setDuplicate(null);
                    setMessage(null);
                    setError(null);
                  }}
                />
              ) : (
              <Input
                id="new-property-search"
                value={url}
                type="url"
                required
                autoComplete="off"
                disabled={busy}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setCandidates([]);
                  setDuplicate(null);
                }}
                placeholder="Paste a property listing URL"
              />
              )}
              {(!appraisalKind || mode !== "address") && searchButton}
            </div>
            {appraisalKind ? (!pastedUrl && !savedMatch && !candidates.length && !busy && (
              <p className="text-sm leading-5 text-base-content/75">
                {mode === "url" ? "Paste the full listing link to review the property."
                  : country === "US" ? "Include the apartment number or paste a Zillow link."
                  : "Include the unit number, if any."}
              </p>
            )) : <p className="text-xs text-muted-foreground">
              {mode === "address"
                ? country === "US"
                  ? "Paste a Zillow home link, or enter the street address, apartment number, city, state and ZIP code."
                  : pastedUrl
                  ? "Paste the full Australian property listing link. You’ll review the imported details next."
                  : "Include the unit number, then select an address to find the property."
                : "Paste the full property listing link. You’ll review the imported details next."}
            </p>}
          </form>
          {!query.trim() && savedResults}
          {notices}
          {mode === "address" && candidates.length > 0 && (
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
                    setQuery(differentUnit.address);
                    onQueryChange?.(differentUnit.address);
                    setDifferentUnit(null);
                    void lookup({ action: "select", candidate: differentUnit }, differentUnit);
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
      ) : (
        draft && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="ghost"
                size="sm"
                className="min-h-11 px-1"
                disabled={form.formState.isSubmitting}
                onClick={() => {
                  setStep("find");
                  setError(null);
                }}
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to property search
              </Button>
              <p className="text-xs text-muted-foreground">
                {storageFailed ? "Unsaved listing" : "Draft kept in this tab"}
              </p>
            </div>
            <form
              noValidate
              onSubmit={(event) => void form.handleSubmit(save)(event)}
              className="space-y-5"
            >
              <fieldset
                disabled={form.formState.isSubmitting}
                className="min-w-0 space-y-5"
              >
                <NewListingReview
                  draft={draft}
                  onDraftChange={setDraft}
                  form={form}
                  agents={agents}
                  onAgentsChange={setAgents}
                  agencyAgents={agencyAgents}
                  appraisalKind={appraisalKind}
                  onImportUrl={appraisalKind && country === "AU" ? () => {
                    setStep("find");
                    if (!rental) setMode("url");
                    setQuery("");
                    setUrl("");
                    setCandidates([]);
                    setMessage(null);
                    setError(null);
                  } : undefined}
                  includeAgents={includeAgents}
                />
              </fieldset>
              {notices}
              <div className={appraisalKind ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" : "flex flex-col items-start justify-between gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center"}>
                <p className="max-w-lg text-sm text-muted-foreground">
                  {appraisalKind ? "Saves the property to your agency library and starts a private draft. Nothing is published." : onSaved ? "Save the property details and continue." : "Create the property record, then choose an appraisal or marketing document. You can add photos and update details at any time."}
                </p>
                <Button
                  type="submit"
                  className={appraisalKind ? "min-h-12 rounded-xl" : undefined}
                  disabled={form.formState.isSubmitting || saved}
                >
                  {form.formState.isSubmitting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  {form.formState.isSubmitting
                    ? "Creating…"
                    : saved
                      ? (onSaved ? "Property saved" : "Listing created")
                      : appraisalKind ? appraisalKind === "sales" ? "Confirm & find sales" : "Confirm & find rentals" : (onSaved ? "Save property and continue" : "Create listing")}
                </Button>
              </div>
            </form>
          </>
        )
      )}
    </div>
  );
}
