"use client";

import { useAgencyCountry } from "@/components/properties/AgencyCountryProvider";
import { countryName } from "@/lib/property-market";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NewListingReview } from "./NewListingReview";
import { withAppraisalPhotoDefaults } from "@/lib/listings/appraisalPhotos";
import { apartmentNumber, streetOnly } from "@/lib/listings/addressSearch";
import { propertyIdentity } from "@/lib/listings/propertyIdentity";
import { PropertyFinder, listingResponse } from "./PropertyFinder";
import type { WorkspaceAppraisalKind } from "@/lib/appraisals/workspaceTypes";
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
import type { ExistingProperty } from "@/lib/listings/propertyLookupTypes";
import type { AgentProfile, Listing } from "@/lib/types";

type NewListingFlowProps = {
  agencyAgents?: AgentProfile[];
  storageKey?: string;
  initialQuery?: string;
  startInSearch?: boolean;
  onQueryChange?: (query: string) => void;
  appraisalKind?: WorkspaceAppraisalKind;
  onPropertyCreated?: (listing: Listing) => Promise<void>;
  onSaved?: (listingId: string) => Promise<boolean>;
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
  startInSearch = false,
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
  const [duplicate, setDuplicate] = useState<ExistingProperty | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const completed = useRef(false);
  const saving = useRef(false);
  const form = useForm<NewListingValues>({
    resolver: zodResolver(appraisalKind === "lease" || appraisalKind === "sales" ? appraisalListingFormSchema : newListingFormSchema),
    defaultValues: valuesFromListing(createEmptyListingDraft({ country: countryName(country) })),
  });
  const values = useWatch({ control: form.control });
  const { reset } = form;
  const rental = appraisalKind === "lease";

  useEffect(() => {
    // Session storage can only be read after hydration, and is scoped to user + agency.
    try {
      const saved = restoreNewListingDraft(sessionStorage.getItem(storageKey));
      if (saved) {
        // Changing property returns to search even if this tab has a review to resume.
        const newSearch = startInSearch || Boolean(incomingQuery && (incomingQuery !== saved.query || saved.mode !== "address"));
        const restoredStep = newSearch || !saved.draft ? "find" : saved.step;
        const restoredQuery = incomingQuery || (rental && saved.mode === "url" ? saved.url : saved.query);
        /* eslint-disable react-hooks/set-state-in-effect */
        setStep(restoredStep);
        setMode(newSearch || rental ? "address" : saved.mode);
        setQuery(restoredQuery);
        onQueryChange?.(restoredQuery);
        setUrl(saved.url);
        setDraft(appraisalKind && saved.draft && !saved.photosReviewed
          ? withAppraisalPhotoDefaults(saved.draft) : saved.draft);
        setAgents(includeAgents ? saved.agents : []);
        setRestored(appraisalKind ? restoredStep === "review" : !newSearch);
        reset(saved.values);
      }
    } catch {
      setStorageFailed(true);
    }
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [storageKey, reset, includeAgents, incomingQuery, startInSearch, onQueryChange, rental, appraisalKind]);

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
    setRestored(false);
    setStep("review");
  }
  async function save(formValues: NewListingValues) {
    if (!draft || saving.current || completed.current) return;
    const source = draft.scraped_listing_json?.propertyLookup?.source;
    if (source && source !== "google") {
      // Permit spelling variants and filling gaps, but never carry another home's
      // imported gallery or valuation across an address edit.
      const original = propertyIdentity(valuesFromListing(draft));
      const edited = propertyIdentity(formValues);
      const unitChanged = country === "AU" &&
        apartmentNumber(draft.property_address ?? "") !== apartmentNumber(formValues.property_address);
      const changed = (["address", "suburb", "state", "postcode"] as const)
        .find(key => original[key] && original[key] !== edited[key]);
      if (unitChanged || changed) {
        form.setError(!changed || changed === "address" ? "property_address" : changed, {
          message: "This address differs from the imported property. Go back and search for the correct address to use its photos and details.",
        }, { shouldFocus: true });
        return;
      }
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
      const result = await listingResponse(response);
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
          {onSaved ? <button type="button" className="mt-2 inline-flex min-h-11 items-center font-medium underline underline-offset-4"
            onClick={async () => {
              if (await onSaved(duplicate.id)) {
                try { sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
              }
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
    </>
  );
  return (
    // Keep the page scrollable above the phone keyboard when typing replaces
    // the recent properties with a much shorter loading state.
    <div className="mx-auto max-w-4xl space-y-5 max-lg:has-[#new-property-search:focus]:min-h-dvh lg:mx-0">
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
        <PropertyFinder
          key={mode}
          country={country}
          query={mode === "url" ? url : query}
          onChange={value => {
            if (mode === "url") setUrl(value);
            else { setQuery(value); onQueryChange?.(value); }
          }}
          onSelect={id => { if (onSaved) void onSaved(id); else router.push(`/listings/${id}`); }}
          onDraft={startDraft}
          duplicate={duplicate ? notices : null}
          onDuplicate={setDuplicate}
          onBackToAddress={mode === "url" ? () => { setMode("address"); setDuplicate(null); } : undefined}
          resume={draft ? { address: form.getValues("property_address"), onClick: () => {
            setError(null);
            setDuplicate(null);
            setStep("review");
          } } : undefined}
        />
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
                  setDuplicate(null);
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
                    setDuplicate(null);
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
                  className="min-h-12 w-full rounded-xl sm:w-auto"
                  disabled={form.formState.isSubmitting || saved}
                >
                  {form.formState.isSubmitting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  {form.formState.isSubmitting
                    ? "Creating…"
                    : saved
                      ? (onSaved ? "Property saved" : "Listing created")
                      : appraisalKind === "str" ? "Create appraisal"
                      : appraisalKind === "sales" ? "Confirm & find sales"
                      : appraisalKind === "lease" ? "Confirm & find rentals"
                      : onSaved ? "Save property and continue" : "Create listing"}
                </Button>
              </div>
            </form>
          </>
        )
      )}
    </div>
  );
}
