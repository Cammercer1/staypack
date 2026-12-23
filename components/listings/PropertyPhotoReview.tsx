"use client";

import { useRef, useState } from "react";
import { Check, ChevronDown, ExternalLink, History, ImageIcon, Layers, Star, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Listing } from "@/lib/types";
import { setListingImageMetaEntry } from "@/lib/listings/listingImageMeta";
import { groupFloorPlans, type groupListingPhotos } from "@/lib/listings/photoGroups";
import type { LookupMedia } from "@/lib/listings/propertyLookupTypes";
import { ListingThumbnail } from "./ListingThumbnail";
import { usePhotoWatermarks } from "./usePhotoWatermarks";

function photoDate(date?: string) {
  const timestamp = date ? Date.parse(date) : NaN;
  return Number.isFinite(timestamp)
    ? new Date(timestamp).toLocaleDateString("en-AU", {
        day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
      })
    : "Date unknown";
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const summary = cn("flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg text-sm font-semibold [&::-webkit-details-marker]:hidden", focus);
const maxPhotos = 25;

function FloorPlans({ media, onRestore }: { media: LookupMedia[]; onRestore: (url: string) => void }) {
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
        {item.planCheck === "floor_plan" && (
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
  gallery: ReturnType<typeof groupListingPhotos>;
  appraisalKind?: "lease" | "sales";
  draft: Listing;
  onChange: (draft: Listing) => void;
};

export function PropertyPhotoReview({ appraisalKind, draft, onChange, gallery }: Props) {
  const [photosOpen, setPhotosOpen] = useState(false);
  const [olderOpen, setOlderOpen] = useState(false);
  const picker = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const media = draft.scraped_listing_json?.propertyLookup?.media ?? [];
  const { latest, older, date, historical } = gallery;
  const preview = draft.hero_image_url || latest[0]?.url;
  const selected = draft.selected_image_urls ?? [];
  const scanPhotos = !appraisalKind || photosOpen || selected.length > 0 || latest[0]?.current;
  const { marks } = usePhotoWatermarks(scanPhotos ? [
    ...latest.map(item => item.url), ...(olderOpen ? older.map(item => item.url) : []), ...selected,
  ] : []);

  function select(urls: string[], hero = draft.hero_image_url) {
    const next = [...new Set(urls)].slice(0, maxPhotos);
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
    trigger.current?.focus();
  }

  function closePicker() {
    if (!picker.current || !trigger.current) return;
    picker.current.open = false;
    trigger.current.focus({ preventScroll: true });
    trigger.current.scrollIntoView?.({ block: "nearest" });
  }

  function grid(items: LookupMedia[], past = false) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item, index) => {
          const picked = selected.includes(item.url);
          const cover = draft.hero_image_url === item.url;
          const full = !picked && selected.length >= maxPhotos;
          const number = index + 1;
          const description = "photo " + number + (item.date ? " from " + photoDate(item.date) : "");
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
              {past && <p className="px-1 pt-2 text-center text-sm text-base-content/80">{photoDate(item.date)}</p>}
              <button type="button" disabled={full} aria-pressed={cover}
                aria-label={`Make ${past ? "older " : ""}photo ${number} the cover`}
                onClick={() => select([...selected, item.url], item.url)}
                className={cn("flex min-h-11 w-full scroll-mt-40 items-center justify-center gap-1.5 rounded-b-xl px-1 text-sm font-medium disabled:opacity-50", focus,
                  cover ? "bg-primary text-primary-content" : "text-primary hover:bg-base-200")}>
                <Star aria-hidden="true" className={cn("size-4 shrink-0", cover && "fill-current")} />
                {cover ? "Cover" : "Set cover"}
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
            <button type="button" onClick={() => select(latest.map(item => item.url))}
              className="du-btn du-btn-sm du-btn-outline h-auto min-h-11 flex-auto px-2 py-2 text-sm sm:flex-none">
              {latest.length > maxPhotos ? "Select first " + maxPhotos + " photos" : historical ? "Select latest photos" : "Select all photos"}
            </button>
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
              : "The first photo you select is the cover. Use the star to change it."}
          </p>
          {grid(latest)}
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-base-300 p-5 text-center text-sm text-base-content/80">
          <ImageIcon className="mx-auto mb-2 size-6" aria-hidden="true" />
          No property photos found. You can add photos later.
        </div>
      )}
      {older.length > 0 && (
        <details className="group/older border-t border-base-300" onToggle={event => setOlderOpen(event.currentTarget.open)}>
          <summary className={summary}>
            Older photos ({older.length})
            <ChevronDown aria-hidden="true" className="ml-auto size-5 shrink-0 group-open/older:rotate-180" />
          </summary>
          {olderOpen && <div className="pt-2">{grid(older, true)}</div>}
        </details>
      )}
    </section>
  );

  return (
    <div data-theme="staypack-workspace" className="space-y-3 rounded-2xl border border-base-300 bg-base-100 p-4 text-base-content sm:p-5">
      {appraisalKind ? (
        <details ref={picker} className="group/photos" onToggle={event => setPhotosOpen(event.currentTarget.open)}>
          <summary ref={trigger} className={cn(summary, "scroll-mt-20")}>
            {preview && <ListingThumbnail className="size-12 rounded-xl min-[360px]:size-16 sm:w-24" address={draft.hero_image_url ? "Selected cover" : "Available photo"} src={preview} />}
            <span className="min-w-0 space-y-0.5">
              <span className="block min-[360px]:text-base">{latest.length ? gallery.countLabel : selected.length ? "Review photos" : "No property photos found"}</span>
              {gallery.detail && <span className="block text-[0.8125rem] leading-5 font-normal text-base-content/80 sm:text-sm">{gallery.detail}</span>}
              <span className="block font-medium text-primary">
                {selected.length ? selected.length + " selected · Edit" : latest.length ? "Choose cover" : "You can add photos later"}
              </span>
            </span>
            <ChevronDown aria-hidden="true" className="ml-auto size-5 shrink-0 group-open/photos:rotate-180" />
          </summary>
          {photos}
        </details>
      ) : photos}
      <FloorPlans media={media} onRestore={restorePhoto} />
      {!appraisalKind && (
        <p className="text-sm text-base-content/80">
          You can create the listing now and finish photos later. At least 5 selected property photos are needed to create marketing material.
        </p>
      )}
    </div>
  );
}
