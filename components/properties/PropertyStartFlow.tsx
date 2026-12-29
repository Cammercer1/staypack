"use client";
import { appraisalPhotoGallery, withAppraisalPhotoDefaults } from "@/lib/listings/appraisalPhotos";
import { PropertyPhotoReview } from "@/components/listings/PropertyPhotoReview";
import { streetOnly } from "@/lib/listings/addressSearch";
import { useRef, useState } from "react";
import type { WorkspaceAppraisalKind } from "@/lib/appraisals/workspaceTypes";
import { ArrowRight } from "lucide-react";
import { NewListingFlow } from "@/components/listings/NewListingFlow";
import { PropertySetup } from "./PropertySetup";
import { PropertyContext } from "./PropertyContext";
import { readPrivateResponse } from "@/components/str-appraisals/useRemoteOptions";
import { getMasterPhotoCount } from "@/lib/listings/collateralPhotoRequirements";
import type { Listing } from "@/lib/types";

export function PropertyStartFlow({ initialListing, storageKey, minimumPhotos = 5, continueLabel, busy = false, openReady = false, appraisalKind, onContinue }: {
  initialListing: Listing | null;
  storageKey: string;
  minimumPhotos?: number;
  continueLabel: string | ((listing: Listing) => string);
  busy?: boolean;
  openReady?: boolean;
  appraisalKind?: WorkspaceAppraisalKind;
  onContinue: (listing: Listing, editFirst?: boolean) => Promise<void>;
}) {
  const [property, setListing] = useState(initialListing);
  const [review, setReview] = useState<Listing | null>(null);
  const listing = review ?? (appraisalKind && property ? withAppraisalPhotoDefaults(property) : property);
  const [search, setSearch] = useState("");
  const [changingProperty, setChangingProperty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const disabled = busy || loading;
  function updateLocation(id: string | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("listing_id", id); else url.searchParams.delete("listing_id");
    url.searchParams.delete("mode");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }
  async function select(id: string) {
    if (pending.current) return false;
    pending.current = true; setLoading(true); setError("");
    try {
      const suffix = appraisalKind === "str" ? "?appraisal=str" : appraisalKind ? "?appraisal=1" : "?view=finder";
      const result = await readPrivateResponse(await fetch(`/api/listings/${id}${suffix}`, { cache: "no-store" }));
      if (result.listing.status !== "active") throw new Error("Choose an active property.");
      setReview(null); setListing(result.listing); setEditing(false); updateLocation(result.listing.id);
      if (openReady && getMasterPhotoCount(result.listing) >= minimumPhotos) await onContinue(result.listing);
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load this property. Try again."); return false; }
    finally { pending.current = false; setLoading(false); }
  }
  async function proceed(property = listing, editFirst = false) {
    if (!property || disabled || dirty || pending.current) return;
    pending.current = true; setLoading(true); setError("");
    try { if (editFirst) await onContinue(property, true); else await onContinue(property); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to continue. Try again."); }
    finally { pending.current = false; setLoading(false); }
  }
  const photoCount = listing ? getMasterPhotoCount(listing) : 0;
  const gallery = appraisalKind && property ? appraisalPhotoGallery(property) : null;
  return <div className="space-y-5">
    {error && <p role="alert" className="du-alert du-alert-error">{error}</p>}
    {!listing ? <fieldset className="min-w-0" disabled={disabled}>
      <NewListingFlow appraisalKind={appraisalKind} storageKey={appraisalKind ? storageKey + ":" + appraisalKind : storageKey}
        startInSearch={changingProperty && Boolean(appraisalKind)}
        includeAgents={false} initialQuery={search} onQueryChange={setSearch} onSaved={select}
        onPropertyCreated={async created => {
          // Keep the saved property available for retry even if draft creation fails.
          setListing(created);
          setReview(appraisalKind ? created : null);
          updateLocation(created.id);
          if (appraisalKind || (openReady && getMasterPhotoCount(created) >= minimumPhotos)) await proceed(created);
        }} />
      {loading && <p role="status" className="mt-3 text-sm">Opening property…</p>}
    </fieldset> : <>
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        {appraisalKind && gallery ? <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border border-base-300 bg-base-100 p-4">
            <div className="min-w-0 space-y-1">
              <h2 className="text-xl font-semibold wrap-anywhere">{streetOnly(listing.property_address ?? "", listing.suburb)}</h2>
              <p>{[listing.suburb, listing.state, listing.postcode].filter(Boolean).join(" ")}</p>
              <p className="text-sm text-base-content/80">{listing.property_type || "Property type missing"} · {appraisalKind === "str" && listing.bedrooms === 0 ? "Studio" : (listing.bedrooms ?? "—") + " bed"} · {listing.bathrooms ?? "—"} bath · {listing.car_spaces ?? "—"} car</p>
            </div>
            {appraisalKind !== "str" && <button type="button" onClick={() => void proceed(listing, true)} className="du-btn du-btn-sm du-btn-ghost min-h-11 px-1">Edit for this appraisal</button>}
          </div>
          <PropertyPhotoReview appraisalKind={appraisalKind} draft={listing} gallery={gallery} onChange={setReview} savedProperty />
          <p className="text-sm text-base-content/80">{appraisalKind === "str"
            ? "Photo choices apply only to this appraisal. Review rooms, guests and amenities next."
            : "Changes apply only to this private appraisal."}</p>
        </> : <PropertyContext listing={listing} onEdit={() => setEditing(true)} />}
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          {!appraisalKind && <p className="text-base-content/65">{photoCount} photo{photoCount === 1 ? "" : "s"} · {listing.bedrooms ?? "—"} bed · {listing.bathrooms ?? "—"} bath</p>}
          <button type="button" disabled={dirty} className="du-btn du-btn-sm du-btn-ghost min-h-11" onClick={() => {
            setChangingProperty(true);
            setReview(null); setListing(null); setEditing(false); setError(""); updateLocation(null);
          }}>Change property</button>
        </div>
        {photoCount < minimumPhotos && <p role="status" className="du-alert">Add and save at least {minimumPhotos} property photo{minimumPhotos === 1 ? "" : "s"} below before preparing a new document.</p>}
        {(editing || photoCount < minimumPhotos) && <PropertySetup key={listing.id} listing={listing} onUpdated={setListing} onDirtyChange={setDirty} />}
      </fieldset>
      <button type="button" disabled={disabled || dirty || (openReady && photoCount < minimumPhotos)} className={appraisalKind ? "du-btn du-btn-primary min-h-12 w-full sm:w-auto" : "du-btn du-btn-sm du-btn-primary min-h-12"} onClick={() => void proceed()}>{disabled ? "Opening…" : typeof continueLabel === "function" ? continueLabel(listing) : continueLabel}<ArrowRight className="size-4" aria-hidden="true" /></button>
    </>}
  </div>;
}
