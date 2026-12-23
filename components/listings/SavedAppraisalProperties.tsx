"use client";

import { ArrowRight } from "lucide-react";
import { useRemoteOptions } from "@/components/str-appraisals/useRemoteOptions";
import type { Listing } from "@/lib/types";
import { apartmentNumber, exactSavedAddress, streetOnly } from "@/lib/listings/addressSearch";
import { ListingThumbnail } from "./ListingThumbnail";

type Match = Pick<Listing, "id" | "property_address" | "suburb" | "state" | "postcode" | "hero_image_url"> & { preview_image_url?: string };

export function useSavedAppraisalProperties(query: string, enabled: boolean, protectUnits: boolean) {
  const options = useRemoteOptions<Match>('/api/properties?preview=1&q=' + encodeURIComponent(query.trim()), "properties", enabled);
  const unit = protectUnits && apartmentNumber(query);
  const data = unit ? options.data.filter(row => apartmentNumber(row.property_address ?? "") === unit) : options.data;
  const exact = data.filter(row => exactSavedAddress(query, row));
  const match = protectUnits && exact.length === 1 ? exact[0] : undefined;
  return { ...options, match, data: match ? [match] : data };
}

export function SavedAppraisalProperties({ query, disabled, onSelect, options }: {
  query: string; disabled: boolean; onSelect: (id: string) => void | Promise<void>;
  options: ReturnType<typeof useSavedAppraisalProperties>;
}) {
  if (options.error) return <p role="alert" className="mt-3 text-sm text-destructive">{options.error}</p>;
  if (options.loading) return <p role="status" className="sr-only">Searching saved properties…</p>;
  if (!options.data.length) return null;
  return <section className="mt-3 rounded-xl border bg-card p-2" aria-label="Saved properties">
    <h3 className="px-2 py-1 text-xs font-semibold text-muted-foreground">{query.trim() ? "Saved properties" : "Recently used properties"}</h3>
    <ul className="max-h-60 divide-y overflow-y-auto">
      {options.data.slice(0, query.trim() ? 20 : 3).map(property => <li key={property.id}>
        <button type="button" disabled={disabled} onMouseDown={event => event.preventDefault()} onClick={() => void onSelect(property.id)} className="flex min-h-16 w-full items-center gap-3 rounded-lg p-2 text-left text-sm hover:bg-muted">
          <ListingThumbnail emptyLabel="No cover photo" src={property.hero_image_url || property.preview_image_url || null} address={property.property_address || "Property"} className="size-12 shrink-0" />
          <span className="min-w-0 flex-1 break-words"><span className="block font-medium">{streetOnly(property.property_address ?? "", property.suburb)}</span>
            <span className="text-muted-foreground">{[property.suburb, property.state, property.postcode].filter(Boolean).join(" ")}</span>
          </span>
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </button>
      </li>)}
    </ul>
  </section>;
}
