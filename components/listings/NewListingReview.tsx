"use client";

import { cn } from "@/lib/utils";
import { ListingThumbnail } from "./ListingThumbnail";
import { usePhotoWatermarks } from "@/components/listings/usePhotoWatermarks";
import { isPropertyProviderDiagnostic } from "@/lib/listings/userFacingPropertyMessages";

import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Check, ChevronDown, ImageIcon, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ListingAgentsEditor } from "@/components/reports/ListingAgentsEditor";
import type { NewListingValues } from "@/lib/listings/newListingDraft";
import { setListingImageMetaEntry } from "@/lib/listings/listingImageMeta";
import { groupListingPhotos } from "@/lib/listings/photoGroups";
import type { LookupMedia } from "@/lib/listings/propertyLookupTypes";
import type { ListingAgentDraft } from "@/lib/reports/listingAgents";
import type { AgentProfile, Listing } from "@/lib/types";

function photoDate(date?: string) {
  return date
    ? new Date(`${date}T00:00:00`).toLocaleDateString("en-AU", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Date unknown";
}

function PropertyPhotos({
  appraisalKind,
  draft,
  onChange,
  gallery,
  scanPhotos = true,
}: {
  gallery: ReturnType<typeof groupListingPhotos>;
  scanPhotos?: boolean;
  appraisalKind?: "lease" | "sales";
  draft: Listing;
  onChange: (draft: Listing) => void;
}) {
  const media = draft.scraped_listing_json?.propertyLookup?.media ?? [];
  const { latest, older, date, historical } = gallery;
  const [olderOpen, setOlderOpen] = useState(false);
  const plans = media.filter((item) => item.role === "floor_plan");
  const selected = draft.selected_image_urls ?? [];
  const { marks } = usePhotoWatermarks(scanPhotos ? [
    ...latest.map(item => item.url), ...(olderOpen ? older.map(item => item.url) : []), ...selected,
  ] : []);

  function select(urls: string[], hero = draft.hero_image_url) {
    const next = [...new Set(urls)].slice(0, 25);
    onChange({
      ...draft,
      selected_image_urls: next,
      hero_image_url: hero && next.includes(hero) ? hero : (next[0] ?? null),
    });
  }
  function restorePhoto(url: string) {
    const scraped = draft.scraped_listing_json;
    const lookup = scraped?.propertyLookup;
    if (!scraped || !lookup) return;
    const media = lookup.media.map((item): LookupMedia => item.url !== url ? item
      : { ...item, role: "photo", planCheck: "photo" });
    onChange({
      ...draft,
      listing_image_meta: setListingImageMetaEntry(draft.listing_image_meta, url, { role: "photo" }),
      scraped_listing_json: { ...scraped, propertyLookup: { ...lookup, media } },
    });
  }

  function grid(items: LookupMedia[]) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item, index) => {
          const picked = selected.includes(item.url);
          return (
            <div
              key={item.url}
              className={cn("overflow-hidden rounded-xl border", picked ? "border-primary ring-1 ring-primary" : "border-border")}
            >
              <button
                type="button"
                aria-pressed={picked}
                aria-label={`${picked ? "Deselect" : "Select"} photo ${index + 1}${item.date ? ` from ${photoDate(item.date)}` : ""}`}
                disabled={!picked && selected.length >= 25}
                onClick={() =>
                  select(
                    picked
                      ? selected.filter((url) => url !== item.url)
                      : [...selected, item.url],
                  )
                }
                className="relative block aspect-[4/3] w-full bg-muted disabled:opacity-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.url}
                  alt={`Property photo ${index + 1}`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                {marks.has(item.url) && <span className="absolute bottom-2 left-2 rounded-full bg-black/75 px-2 py-1 text-xs font-medium text-white">Check logo</span>}
                {picked && (
                  <span className="absolute right-2 top-2 rounded-full bg-primary p-1 text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
              <div className="flex min-h-10 items-center justify-between gap-1 px-2 py-1 text-xs">
                <span className="text-muted-foreground">
                  {item.current ? "Listing photo" : photoDate(item.date)}
                </span>
                {picked && (
                  <button
                    type="button"
                    onClick={() => select(selected, item.url)}
                    aria-label={`Make photo ${index + 1} the cover`}
                    aria-pressed={draft.hero_image_url === item.url}
                    className="flex items-center gap-1 rounded p-1 hover:bg-muted"
                  >
                    <Star
                      className={cn("h-3 w-3", draft.hero_image_url === item.url && "fill-primary text-primary")}
                    />
                    {draft.hero_image_url === item.url ? "Cover" : "Set cover"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section
      className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6"
      aria-labelledby="new-photos-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="new-photos-heading" className="font-semibold">
            Property photos
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {selected.length} of 25 selected. Choose a cover photo using the
            star.
          </p>
        </div>
        {selected.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => select([])}
          >
            Clear selection
          </Button>
        )}
      </div>
      {marks.size > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          Some listing photos may have a watermark. Look for “Check logo” below. You can choose a different photo now or review framing in the proposal.
        </p>}
      {historical && (
        <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          <p>
            {latest[0]?.fromSale && date ? "Images from the sale on " + photoDate(date) :
              "These are historical photos" + (date ? `, most recently dated ${photoDate(date)}` : "")}.
            Check that they still represent the property before using them.
          </p>
          {latest.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => select(latest.map((item) => item.url))}
            >
              Select latest photos
            </Button>
          )}
        </div>
      )}
      {latest.length ? (
        grid(latest)
      ) : (
        <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          <ImageIcon className="mx-auto mb-2 h-6 w-6" />
          No property photos found. You can upload photos after creating the
          listing.
        </div>
      )}
      {older.length > 0 && (
        <details className="space-y-3" onToggle={event => setOlderOpen(event.currentTarget.open)}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
            <ChevronDown aria-hidden="true" className={cn("size-4", olderOpen && "rotate-180")} />
            Older photos ({older.length})
          </summary>
          {olderOpen && <div className="pt-3">{grid(older)}</div>}
        </details>
      )}
      {plans.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
            Floor plans ({plans.length})
          </summary>
          <p className="my-3 text-sm text-muted-foreground">
            Saved separately from your photo selection. Review historical plans
            before using them.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {plans.map((item, index) => (
              <div key={item.url} className="min-w-0 rounded-xl border p-2">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.url}
                    alt={`Floor plan ${index + 1}`}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-contain"
                  />
                  <span className="text-xs text-muted-foreground">
                    {item.current ? "Listing floor plan" : photoDate(item.date)}
                  </span>
                </a>
                {item.planCheck === "floor_plan" && (
                  <button
                    type="button"
                    className="du-btn du-btn-sm du-btn-outline mt-2 h-auto min-h-11 w-full px-1 py-1 text-xs"
                    aria-label={"Move to photos, floor plan " + (index + 1)}
                    onClick={() => restorePhoto(item.url)}
                  >
                    Move to photos
                  </button>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
      <p className="text-xs text-muted-foreground">
        {appraisalKind ? "Photos are optional. Choose a cover to personalise your proposal." :
          "You can create the listing now and finish photos later. At least 5 selected property photos are needed to create marketing material."}
      </p>
    </section>
  );
}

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
  appraisalKind?: "lease" | "sales";
  onImportUrl?: () => void;
  includeAgents?: boolean;
}) {
  const [photosOpen, setPhotosOpen] = useState(false);
  const source = draft.scraped_listing_json?.propertyLookup;
  const gallery = groupListingPhotos(source?.media);
  const latest = gallery.latest[0];
  const preview = draft.hero_image_url || latest?.url;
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
        <Label htmlFor={`new-${name}`}>{label}</Label>
        <Input
          id={`new-${name}`}
          {...form.register(name)}
          placeholder={placeholder}
          inputMode={numeric ? "numeric" : undefined}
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
        className="space-y-5 rounded-2xl border bg-card p-5 sm:p-6"
        aria-labelledby="new-details-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="new-details-heading" className="font-semibold">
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
          {appraisalKind ? "Check the address, property type and room counts before searching for comparable " + (appraisalKind === "sales" ? "sales." : "rentals.") :
            "Check the unit and street number, then confirm or correct the details below. Only the street address is required to get started."}
        </p>
        {source?.source === "url" && draft.listing_url && <details className="text-sm text-muted-foreground">
          <summary className="w-fit cursor-pointer py-2">Listing source</summary>
          {provider && <p>{provider}</p>}
          <p className="break-all">{draft.listing_url}</p>
        </details>}
        {draft.scraped_listing_json?.warnings.filter((warning) => !isPropertyProviderDiagnostic(warning)).map((warning, index) => (
          <p
            key={index}
            className="du-alert du-alert-warning du-alert-soft text-sm"
          >
            {warning}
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
        <div className="grid grid-cols-3 gap-3">
          {field("bedrooms", "Bedrooms", "Unknown", true)}
          {field("bathrooms", "Bathrooms", "Unknown", true)}
          {field("car_spaces", "Car spaces", "Unknown", true)}
        </div>
        {draft.scraped_listing_json?.floorAreaSqm && (
          <p className="text-sm text-muted-foreground">
            Property profile: {draft.scraped_listing_json.floorAreaSqm} m²
            internal area
            {source?.features?.length ? ` · ${source.features.join(", ")}` : ""}
          </p>
        )}
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer text-sm font-medium">
            Listing copy and price (optional)
            {draft.listing_title || draft.display_price ? " · Imported" : ""}
          </summary>
          <div className="mt-4 space-y-4">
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-sm">
          <p>No photos found by address. Try a current or sold listing link, or add photos later.</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={onImportUrl}>Import listing URL</Button>
        </div>
      ) : appraisalKind ? <details
        className="group/photos rounded-2xl border bg-card p-4"
        onToggle={event => setPhotosOpen(event.currentTarget.open)}
      >
        <summary className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium">
          {preview && <ListingThumbnail className="h-14 w-14 rounded-lg sm:w-20" address={draft.hero_image_url ? "Selected cover" : "Available photo"} src={preview} />}
          <span className="min-w-0">
            {latest ? gallery.countLabel : selected ? "Review photos" : "No property photos found"}
            {gallery.detail && <span className="block text-xs font-normal text-muted-foreground">{gallery.detail}</span>}
            <span className="block font-normal">
              {selected ? selected + " selected · Review photos" : latest ? "Choose cover" : "You can add photos later"}
            </span>
          </span>
          <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 group-open/photos:rotate-180" />
        </summary>
        <PropertyPhotos
          appraisalKind={appraisalKind}
          draft={draft}
          onChange={onDraftChange}
          gallery={gallery}
          scanPhotos={photosOpen || selected > 0 || Boolean(latest?.current)}
        />
      </details> : <PropertyPhotos gallery={gallery} draft={draft} onChange={onDraftChange} />}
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
