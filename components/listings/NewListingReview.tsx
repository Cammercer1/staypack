"use client";

import type { WorkspaceAppraisalKind } from "@/lib/appraisals/workspaceTypes";

import { useEffect, useRef } from "react";
import { PropertyPhotoReview } from "./PropertyPhotoReview";
import { isPropertyProviderDiagnostic } from "@/lib/listings/userFacingPropertyMessages";

import type { UseFormReturn } from "react-hook-form";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ListingAgentsEditor } from "@/components/reports/ListingAgentsEditor";
import type { NewListingValues } from "@/lib/listings/newListingDraft";
import { groupListingPhotos } from "@/lib/listings/photoGroups";
import { appraisalPhotoGallery } from "@/lib/listings/appraisalPhotos";
import type { ListingAgentDraft } from "@/lib/reports/listingAgents";
import type { AgentProfile, Listing } from "@/lib/types";

export function NewListingReview({
  draft,
  onDraftChange,
  form,
  agents,
  onAgentsChange,
  agencyAgents,
  appraisalKind,
  onImportUrl,
  includeAgents = true,
}: {
  draft: Listing;
  onDraftChange: (draft: Listing) => void;
  form: UseFormReturn<NewListingValues>;
  agents: ListingAgentDraft[];
  onAgentsChange: (agents: ListingAgentDraft[]) => void;
  agencyAgents: AgentProfile[];
  appraisalKind?: WorkspaceAppraisalKind;
  onImportUrl?: () => void;
  includeAgents?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (appraisalKind) heading.current?.focus({ preventScroll: true });
  }, [appraisalKind]);

  const source = draft.scraped_listing_json?.propertyLookup;
  const gallery = appraisalKind ? appraisalPhotoGallery(draft) : groupListingPhotos(source?.media);
  const latest = gallery.latest[0];
  // The picker presents this same warning alongside the relevant photos.
  // Leave other warnings (and the original imported data) intact.
  const warnings = draft.scraped_listing_json?.warnings.filter(message =>
    !isPropertyProviderDiagnostic(message) &&
    !(gallery.historical && gallery.date && message === `Historical photos are dated ${gallery.date}. Review them before use.`),
  );
  const selected = draft.selected_image_urls?.length ?? 0;
  const purpose = draft.listing_purpose;
  const provider = draft.scraped_listing_json?.warnings.find(message => /Imported from .* via /i.test(message))?.match(/via (RapidAPI|Apify|Bright Data)/i)?.[1];
  function field(
    name: keyof NewListingValues,
    label: string,
    placeholder = "",
    numeric = false,
  ) {
    const error = form.formState.errors[name];
    return (
      <div className={appraisalKind && name === "suburb" ? "col-span-2 space-y-1.5 sm:col-span-1" : "space-y-1.5"} key={name}>
        <Label className={appraisalKind && numeric ? "text-[0.8125rem] leading-5 min-[360px]:text-sm" : "leading-5"} htmlFor={`new-${name}`}>{label}</Label>
        <Input
          id={`new-${name}`}
          {...form.register(name)}
          className={appraisalKind ? "scroll-mt-20 border-base-content/50 focus-visible:border-primary focus-visible:ring-primary/20" : undefined}
          placeholder={placeholder}
          inputMode={name === "bathrooms" ? "decimal" : numeric ? "numeric" : undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `new-${name}-error` : undefined}
        />
        {error && (
          <p id={`new-${name}-error`} className="text-sm text-destructive">
            {error.message}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <section
        className={appraisalKind ? "space-y-4 rounded-2xl border border-base-300 bg-base-100 p-4 sm:p-6" : "space-y-5 rounded-2xl border bg-card p-5 sm:p-6"}
        aria-labelledby="new-details-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 ref={heading} tabIndex={-1} id="new-details-heading" className="scroll-mt-20 text-lg font-semibold">
            Property details
          </h3>
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            {source?.activeListingId
              ? "Active listing found"
              : source?.source === "domain" || source?.source === "zillow"
                ? "Property profile found"
                : source?.source === "url"
                  ? "Listing imported"
                  : source
                    ? "Address found"
                    : "Manual entry"}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          {appraisalKind === "str" ? "Check the address. You can adjust rooms, guest capacity and amenities next." :
            appraisalKind ? "Check the address and room counts. You can edit them here." :
            "Check the unit and street number, then confirm or correct the details below. Only the street address is required to get started."}
        </p>
        {source?.source === "url" && draft.listing_url && <details className="text-sm text-muted-foreground">
          <summary className="w-fit cursor-pointer py-2">Listing source</summary>
          {provider && <p>{provider}</p>}
          <p className="break-all">{draft.listing_url}</p>
        </details>}
        {warnings?.map((warning, index) => (
          <p
            key={index}
            className="du-alert du-alert-warning items-start gap-2.5 rounded-xl px-3 text-sm leading-5"
          >
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{warning}</span>
          </p>
        ))}
        {field(
          "property_address",
          "Street address",
          "e.g. 18/8–12 Ascot Street",
        )}
        <div className={appraisalKind ? "grid grid-cols-2 gap-4 sm:grid-cols-3" : "grid gap-4 sm:grid-cols-3"}>
          {field("suburb", form.watch("country") === "US" ? "City" : "Suburb")}
          {field("state", "State", form.watch("country") === "US" ? "CA" : "NSW")}
          {field("postcode", form.watch("country") === "US" ? "ZIP code" : "Postcode", form.watch("country") === "US" ? "90048" : "2033", true)}
        </div>
        {field("property_type", "Property type", "e.g. Apartment")}
        {appraisalKind === "str" ? (
          <p className="text-sm text-base-content/80">
            {draft.bedrooms === 0 ? "Studio" : (draft.bedrooms ?? "—") + " bed"} · {draft.bathrooms ?? "—"} bath · {draft.car_spaces ?? "—"} car
          </p>
        ) : <div className={appraisalKind ? "grid grid-cols-[repeat(auto-fit,minmax(min(100%,4.5rem),1fr))] items-end gap-2 sm:grid-cols-3 sm:gap-3" : "grid grid-cols-3 gap-2 sm:gap-3"}>
          {field("bedrooms", "Bedrooms", appraisalKind ? "—" : "Unknown", true)}
          {field("bathrooms", "Bathrooms", appraisalKind ? "—" : "Unknown", true)}
          {field("car_spaces", "Car spaces", appraisalKind ? "—" : "Unknown", true)}
        </div>}
        {draft.scraped_listing_json?.floorAreaSqm && (
          <p className="text-sm text-muted-foreground">
            Property profile: {draft.scraped_listing_json.floorAreaSqm} m²
            internal area
            {source?.features?.length ? ` · ${source.features.join(", ")}` : ""}
          </p>
        )}
        <details className="rounded-xl border border-base-300 px-3">
          <summary className="min-h-12 cursor-pointer py-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary">
            Listing copy and price (optional)
            {(draft.listing_title || draft.display_price) && <span className={appraisalKind ? "hidden sm:inline" : undefined}> · Imported</span>}
          </summary>
          <div className="space-y-4 pb-4">
            {field("listing_title", "Headline")}
            <div className="space-y-1.5">
              <Label htmlFor="new-listing_description">Description</Label>
              <Textarea
                id="new-listing_description"
                {...form.register("listing_description")}
                className="max-h-80"
              />
            </div>
            {field("advertised_sale_price", "Advertised sale price", "e.g. $1,175,000")}
            {field("advertised_weekly_rent", form.watch("country") === "US" ? "Advertised monthly rent (USD)" : "Advertised weekly rent", form.watch("country") === "US" ? "e.g. $6000 per month" : "e.g. $850 per week")}
            {purpose === "lease" && field("bond", "Bond", "Optional")}
          </div>
        </details>
      </section>
      {appraisalKind && !latest && !selected && onImportUrl && source && source.source !== "url" && !source.media.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-base-300 bg-base-100 p-4 text-sm">
          <p>No photos found by address. Import a listing link or upload photos when you review the proposal.</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={onImportUrl}>Import listing URL</Button>
        </div>
      ) : <PropertyPhotoReview appraisalKind={appraisalKind} gallery={gallery} draft={draft} onChange={onDraftChange} />}
      {includeAgents && <ListingAgentsEditor
        agents={agents}
        agencyAgents={agencyAgents}
        onChange={onAgentsChange}
        description={
          source?.activeListingId
            ? `Imported from the active listing${source.agencyName ? ` with ${source.agencyName}` : ""}, including available agent photos. Review the contacts, or choose your own team.`
            : source?.source === "url"
              ? "Review any contacts imported from the listing URL, or choose up to two agents from your own team."
              : "Optional. Choose up to two agents from your team or enter their details. Historical listing agents are not assigned automatically."
        }
      />}
    </div>
  );
}
