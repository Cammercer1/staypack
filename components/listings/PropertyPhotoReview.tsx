"use client";

import type { WorkspaceAppraisalKind } from "@/lib/appraisals/workspaceTypes";

import { useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, History, ImageIcon, Layers, Star, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Listing } from "@/lib/types";
import { setListingImageMetaEntry } from "@/lib/listings/listingImageMeta";
import { groupFloorPlans, type groupListingPhotos, photoDate } from "@/lib/listings/photoGroups";
import type { LookupMedia } from "@/lib/listings/propertyLookupTypes";
import { ListingThumbnail } from "./ListingThumbnail";
import { usePhotoWatermarks } from "./usePhotoWatermarks";
import type { ReviewedProperty } from "@/lib/listings/appraisalPhotos";
import { MAX_REPORT_IMAGES } from "@/lib/reports/constants";
import { MAX_LANDING_IMAGES as maxPhotos } from "@/lib/listings/collateralImageLimits";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const summary = cn("flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg text-sm font-semibold [&::-webkit-details-marker]:hidden", focus);

function FloorPlans({ media, onRestore }: { media: LookupMedia[]; onRestore?: (url: string) => void }) {
  const { first, remaining, allOlder } = groupFloorPlans(media);
  const toggle = useRef<HTMLElement>(null);
  if (!first) return null;

  function plan(item: LookupMedia, index: number) {
    const label = item.current ? "Current listing" : photoDate(item.date);
    return (
      <div key={item.url} className="min-w-0 space-y-2">
        <a href={item.url} target="_blank" rel="noreferrer"
          className={cn("group/plan block rounded-xl border border-base-300 p-2 hover:border-primary", focus)}>
          <div className={index === 0 ? "h-48 sm:h-60" : "h-32"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.url} alt={`Floor plan ${index + 1}`} loading="lazy"
              width={480} height={320} className="h-full w-full rounded-lg object-contain" />
          </div>
          <span className="mt-2 flex items-center justify-between gap-1 px-1 text-sm font-medium group-hover/plan:underline">
            {label}
            <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Opens in a new tab</span>
          </span>
        </a>
        {onRestore && item.planCheck === "floor_plan" && (
          <button type="button" className="du-btn du-btn-sm du-btn-outline h-auto min-h-11 w-full px-1 py-2 text-sm"
            aria-label={"Move to photos, floor plan " + (index + 1)}
            onClick={() => {
              // The correction removes this button, sometimes the entire section.
              toggle.current?.focus();
              onRestore(item.url);
            }}>
            Move to photos
          </button>
        )}
      </div>
    );
  }

  return (
    <details className="group/plans border-t border-base-300 pt-1">
      <summary ref={toggle} className={summary}>
        <Layers className="size-5 shrink-0" aria-hidden="true" />
        <span>Floor plans ({remaining.length + 1})</span>
        <ChevronDown className="ml-auto size-5 shrink-0 group-open/plans:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 pb-3">
        <p className="text-sm text-base-content/80">Floor plans stay separate from your photos. Check the layout is still accurate.</p>
        {plan(first, 0)}
        {remaining.length > 0 && (
          <details className="group/older-plans">
            <summary className={summary}>
              {allOlder ? "Older floor plans" : "More floor plans"} ({remaining.length})
              <ChevronDown className="ml-auto size-4 shrink-0 group-open/older-plans:rotate-180" aria-hidden="true" />
            </summary>
            <div className="grid min-[360px]:grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
              {remaining.map((item, index) => plan(item, index + 1))}
            </div>
          </details>
        )}
      </div>
    </details>
  );
}

type Props = {
  gallery: ReturnType<typeof groupListingPhotos> & { additional?: LookupMedia[] };
  savedProperty?: boolean;
  appraisalKind?: WorkspaceAppraisalKind;
  draft: ReviewedProperty;
  onChange: (draft: Listing) => void;
};

export function PropertyPhotoReview({ appraisalKind, draft, onChange, gallery, savedProperty }: Props) {
  const [photosOpen, setPhotosOpen] = useState(false);
  const [olderOpen, setOlderOpen] = useState(false);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const picker = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const media = draft.scraped_listing_json?.propertyLookup?.media ?? [];
  const { latest, older, date, historical, additional = [] } = gallery;
  const preview = draft.hero_image_url || latest[0]?.url;
  const selected = draft.selected_image_urls ?? [];
  const cover = [...latest, ...older, ...additional].find(item => item.url === draft.hero_image_url);
  const usable = latest.filter(item => !unavailable.includes(item.url));
  const defaults = usable.slice(0, MAX_REPORT_IMAGES).map(item => item.url);
  const imported = draft.importedSelection;
  const defaultsSelected = selected.length === defaults.length && defaults.every((url, i) => selected[i] === url) &&
    draft.hero_image_url === defaults[0];
  const allLatest = usable.length > MAX_REPORT_IMAGES && usable.slice(0, maxPhotos).every(item => selected.includes(item.url));
  const smallSetIncluded = appraisalKind && usable.length <= MAX_REPORT_IMAGES && usable.length === selected.length &&
    usable.every(item => selected.includes(item.url));
  const bulkLabel = !appraisalKind && historical ? "Select latest photos"
    : allLatest && appraisalKind ? "Use first " + defaults.length
    : usable.length > maxPhotos ? "Select first " + maxPhotos
    : !appraisalKind ? "Select all photos"
    : usable.length === 1 ? "Select photo" : "Select all " + usable.length;
  const scanPhotos = !appraisalKind || photosOpen;
  const { marks } = usePhotoWatermarks(scanPhotos ? [
    ...latest.map(item => item.url), ...additional.map(item => item.url), ...(olderOpen ? older.map(item => item.url) : []), ...selected,
  ] : []);

  function select(urls: string[], hero = draft.hero_image_url) {
    const next = [...new Set(urls)].slice(0, maxPhotos);
    onChange({
      ...draft,
      selected_image_urls: next,
      hero_image_url: hero && next.includes(hero) ? hero : (next[0] ?? null),
    });
  }

  function replaceMissingCover(url: string) {
    if (url !== draft.hero_image_url || !navigator.onLine || unavailable.includes(url)) return;
    setUnavailable(previous => [...previous, url]);
    const remaining = selected.filter(item => item !== url);
    // Stay within the selected set. Never substitute an older campaign or
    // silently add a photo the agent previously removed.
    select(remaining, remaining[0] ?? null);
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
    trigger.current?.focus();
  }

  function closePicker() {
    if (!picker.current || !trigger.current) return;
    picker.current.open = false;
    trigger.current.focus({ preventScroll: true });
    trigger.current.scrollIntoView?.({ block: "nearest" });
  }

  function grid(items: LookupMedia[], group: "latest" | "older" | "additional" = "latest") {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item, index) => {
          const picked = selected.includes(item.url);
          const cover = draft.hero_image_url === item.url;
          const missing = unavailable.includes(item.url);
          const full = missing || (!picked && selected.length >= maxPhotos);
          const number = index + 1;
          const description = (group === "additional" ? "library " : "") + "photo " + number + (item.date ? " from " + photoDate(item.date) : "");
          return (
            <div key={item.url} className={cn("min-w-0 rounded-xl border",
              picked ? "border-primary ring-1 ring-primary" : "border-base-300")}>
              <button type="button" aria-pressed={picked}
                aria-label={`${picked ? "Deselect" : "Select"} ${description}${marks.has(item.url) ? ", check logo" : ""}`}
                disabled={full}
                onClick={() => select(picked ? selected.filter(url => url !== item.url) : [...selected, item.url])}
                className={cn("relative block aspect-[4/3] w-full scroll-mt-40 rounded-t-xl bg-base-200 disabled:opacity-50", focus)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} alt={`Property photo ${number}`} loading="lazy"
                  className="h-full w-full rounded-t-xl object-cover" />
                {marks.has(item.url) && <span className="absolute bottom-1 left-1 rounded-md bg-neutral px-2 py-1 text-xs font-medium text-neutral-content">Check logo</span>}
                <span aria-hidden="true" className={cn("absolute right-2 top-2 grid size-6 place-items-center rounded-full border-2 shadow-sm",
                  picked ? "border-base-100 bg-primary text-primary-content" : "border-base-content/70 bg-base-100")}>
                  {picked && <Check className="size-4" strokeWidth={3} />}
                </span>
              </button>
              {group === "older" && <p className="px-1 pt-2 text-center text-sm text-base-content/80">{photoDate(item.date)}</p>}
              <button type="button" disabled={full} aria-pressed={cover}
                aria-label={`Make ${group === "older" ? "older " : group === "additional" ? "library " : ""}photo ${number} the cover`}
                onClick={() => select([...selected, item.url], item.url)}
                className={cn("flex min-h-11 w-full scroll-mt-40 items-center justify-center gap-1.5 rounded-b-xl px-1 text-sm font-medium disabled:opacity-50", focus,
                  cover ? "bg-primary text-primary-content" : "text-primary hover:bg-base-200")}>
                <Star aria-hidden="true" className={cn("size-4 shrink-0", cover && "fill-current")} />
                {missing ? "Unavailable" : cover ? "Cover" : "Set cover"}
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  const photos = (
    <section aria-labelledby="new-photos-heading" className={cn("space-y-4", appraisalKind && "mt-4 border-t border-base-300 pb-4 pt-2")}>
      <div className={cn("flex flex-wrap items-center justify-between gap-2", appraisalKind && "sticky top-16 z-10 -mx-4 bg-base-100 px-4 py-2 sm:-mx-5 sm:px-5 lg:top-0")}>
        <div>
          <h3 id="new-photos-heading" className="text-lg font-semibold">Property photos</h3>
          <p role="status" aria-atomic="true" className="mt-1 text-sm tabular-nums text-base-content/80">
            {selected.length} of {maxPhotos} selected
          </p>
        </div>
        {appraisalKind && (
          <button type="button" onClick={closePicker} className="du-btn du-btn-sm du-btn-primary min-h-11 px-4 text-sm">
            Done
          </button>
        )}
      </div>
      {historical && (
        <div role="note" className="du-alert du-alert-warning items-start gap-2.5 rounded-xl px-3 text-sm leading-5">
          <History aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">
              {date ? (latest[0]?.fromSale ? "Sale photos from " : "Photos from ") + photoDate(date) : "Historical photos"}
            </p>
            <p className="mt-1">Check these still reflect the property.</p>
          </div>
        </div>
      )}
      {marks.size > 0 && (
        <div role="note" className="du-alert du-alert-warning items-start gap-2.5 rounded-xl px-3 text-sm leading-5">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p>Photos marked “Check logo” may have a watermark. Choose another photo or review the crop in your proposal.</p>
        </div>
      )}
      {latest.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {smallSetIncluded || !usable.length ? (
              <p className="flex-1 text-sm font-medium">{!usable.length ? "Photos unavailable" : usable.length === 1 ? "Photo included" : "All " + usable.length + " included"}</p>
            ) : (
              <button type="button" onClick={() => appraisalKind && allLatest
                ? select(defaults, defaults[0]) : select(usable.map(item => item.url))}
                className="du-btn du-btn-sm du-btn-outline h-auto min-h-11 flex-auto px-2 py-2 text-sm sm:flex-none">
                {bulkLabel}
              </button>
            )}
            {savedProperty && imported?.length && defaultsSelected ? (
              <button type="button" className="du-btn du-btn-sm du-btn-ghost min-h-11 h-auto px-2 py-2 text-sm"
                onClick={() => select(imported, imported[0])}>Use saved selection ({imported.length})</button>
            ) : savedProperty && !allLatest && !defaultsSelected && defaults.length > 0 ? (
              <button type="button" className="du-btn du-btn-sm du-btn-ghost min-h-11 h-auto px-2 py-2 text-sm"
                onClick={() => select(defaults, defaults[0])}>Use latest {defaults.length}</button>
            ) : null}
            {selected.length > 0 && (
              <button type="button" aria-label="Clear selection"
                className="du-btn du-btn-sm du-btn-ghost min-h-11 px-2 text-sm" onClick={() => select([])}>
                Clear
              </button>
            )}
          </div>
          <p className="min-h-10 text-sm text-base-content/80 sm:min-h-5">
            {selected.length >= maxPhotos
              ? "Deselect a photo to add another."
              : "Tap a photo to include or remove it. Use the star to set the cover."}
          </p>
          {grid(latest)}
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-base-300 p-5 text-center text-sm text-base-content/80">
          <ImageIcon className="mx-auto mb-2 size-6" aria-hidden="true" />
          No property photos found. You can add photos later.
        </div>
      )}
      {additional.length > 0 && (
        <div className="space-y-2 border-t border-base-300 pt-3">
          <h4 className="text-sm font-semibold">Other library photos</h4>
          {grid(additional, "additional")}
        </div>
      )}
      {older.length > 0 && (
        <details className="group/older border-t border-base-300" onToggle={event => setOlderOpen(event.currentTarget.open)}>
          <summary className={summary}>
            Older photos ({older.length})
            <ChevronDown aria-hidden="true" className="ml-auto size-5 shrink-0 group-open/older:rotate-180" />
          </summary>
          {olderOpen && <div className="pt-2">{grid(older, "older")}</div>}
        </details>
      )}
    </section>
  );

  return (
    <div data-theme="staypack-workspace" className="space-y-3 rounded-2xl border border-base-300 bg-base-100 p-4 text-base-content sm:p-5">
      {appraisalKind && !latest.length ? (
        <p className="text-sm text-base-content/80">No property photos found. Upload photos when you review the proposal.</p>
      ) : appraisalKind ? (
        <details ref={picker} className="group/photos" onToggle={event => setPhotosOpen(event.currentTarget.open)}>
          <summary ref={trigger} className={cn(summary, "scroll-mt-20")}>
            {preview && <ListingThumbnail eager onUnavailable={replaceMissingCover} className="size-14 rounded-xl min-[360px]:size-16 sm:w-24" address={draft.hero_image_url ? "Selected cover" : "Available photo"} src={preview} />}
            <span className="min-w-0 space-y-0.5">
              <span className="block min-[360px]:text-base">{selected.length
                ? selected.length + (selected.length === 1 ? " photo selected" : " photos selected") : "No photos selected"}</span>
              <span className="block font-normal text-base-content/80">
                {cover ? cover.current ? "Cover ready" : cover.date ? "Cover · " + photoDate(cover.date) : "Historical cover" : "No cover photo"}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-primary">{selected.length ? "Change photos" : "Choose photos"}</span>
                {older.length > 0 && <span className="font-normal text-base-content/80"><span aria-hidden="true" className="hidden min-[390px]:inline">· </span>{older.length} older<span className="sr-only"> photos available</span></span>}
              </span>
            </span>
            <ChevronDown aria-hidden="true" className="ml-auto size-5 shrink-0 group-open/photos:rotate-180" />
          </summary>
          {photos}
        </details>
      ) : photos}
      {unavailable.length > 0 && <p role="status" className="text-sm text-base-content/80">
        {selected.length ? "A photo couldn’t load. The next selected photo is now the cover." : "The cover couldn’t load. Choose another photo or upload one when you review the proposal."}
      </p>}
      <FloorPlans media={media} onRestore={savedProperty ? undefined : restorePhoto} />
      {!appraisalKind && (
        <p className="text-sm text-base-content/80">
          You can create the listing now and finish photos later. At least 5 selected property photos are needed to create marketing material.
        </p>
      )}
    </div>
  );
}
