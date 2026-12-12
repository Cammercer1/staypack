"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Images, Loader2 } from "lucide-react";
import { ListingThumbnail } from "@/components/listings/ListingThumbnail";
import {
  readPrivateResponse,
  useRemoteOptions,
} from "@/components/str-appraisals/useRemoteOptions";
import { artworkInk } from "@/lib/branding/contrast";
import { recordActivity } from "@/lib/social/activity";
import type { Listing } from "@/lib/types";

type Property = Pick<
  Listing,
  "id" | "hero_image_url" | "property_address" | "listing_purpose"
>;

export function SocialShortcut({
  listingId,
  children,
}: {
  listingId: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const offered = useRef(false);
  const source = children ? "recent" : "brochure";
  useEffect(() => {
    if (!offered.current) recordActivity("offered", source);
    offered.current = true;
  }, [source]);
  async function open() {
    if (busy) return;
    setBusy(true);
    setError("");
    recordActivity("started", source);
    try {
      const response = await fetch("/api/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listing_id: listingId }),
      });
      if (response.status === 409 || response.status === 422) {
        router.push(`/social/new?listing_id=${encodeURIComponent(listingId)}`);
        return;
      }
      const { path } = await readPrivateResponse(response);
      router.push(path + "?from=" + source);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open this post.");
      setBusy(false);
    }
  }
  const Icon = busy ? Loader2 : children ? ArrowUpRight : Images;
  return (
    <div className="min-w-0">
      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        onClick={open}
        className={
          children
            ? "group relative block w-full overflow-hidden rounded-xl border border-base-300 text-left shadow-sm transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary"
            : "du-btn du-btn-primary min-h-12"
        }
      >
        {children}
        <span
          className={
            children
              ? "absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-base-100 text-base-content"
              : ""
          }
        >
          <Icon
            className={busy ? "size-4 animate-spin" : "size-4"}
            aria-hidden="true"
          />
        </span>
        {children ? (
          <span className="sr-only">Make social posts</span>
        ) : (
          "Make social posts for this property"
        )}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function RecentSocialProperties({
  colour,
  agency,
  empty,
}: {
  colour: string;
  agency: string;
  empty: boolean;
}) {
  const options = useRemoteOptions<Property>(
    "/api/properties",
    "properties",
    true,
  );
  const ready = options.data
    .filter((property) => property.hero_image_url)
    .slice(0, 3);
  if (options.loading)
    return (
      <div
        className="du-skeleton h-40"
        aria-label="Finding recent properties"
      />
    );
  if (!ready.length && !empty) return null;
  return (
    <section className="space-y-4">
      <h2 className="font-display text-2xl">
        {ready.length
          ? "Start from a recent property"
          : "Your first branded post"}
      </h2>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {ready.map((p) => (
          <SocialShortcut key={p.id} listingId={p.id}>
            <ListingThumbnail
              src={p.hero_image_url}
              address=""
              className="aspect-[2/1] h-auto w-full rounded-none"
            />
            <span className="absolute left-0 top-4 max-w-[75%] truncate bg-white px-3 py-2 text-sm font-bold text-black">
              {agency}
            </span>
            <span
              className="block p-4"
              style={{ backgroundColor: colour, color: artworkInk(colour) }}
            >
              <span className="text-xs font-bold uppercase tracking-widest">
                {p.listing_purpose === "lease" ? "For lease" : "Just listed"}
              </span>
              <span className="mt-1 block truncate text-lg font-semibold">
                {p.property_address || "Untitled property"}
              </span>
            </span>
          </SocialShortcut>
        ))}
        {!ready.length && (
          <>
            <div className="overflow-hidden rounded-xl">
              <ListingThumbnail
                src="/marketing/property-exterior.webp"
                address="Example property"
                className="aspect-[2/1] h-auto w-full rounded-none"
              />
              <div
                className="p-4"
                style={{ backgroundColor: colour, color: artworkInk(colour) }}
              >
                <p className="text-xs font-bold uppercase tracking-widest">
                  Just listed
                </p>
                <p className="mt-1 text-xl font-bold">{agency}</p>
              </div>
            </div>
            <div className="self-center space-y-3 text-sm leading-6">
              <p>
                Pick a saved property or import a new one. Start with its cover
                photo and your agency branding, then add an inspection time or
                customise the caption.
              </p>
              <Link href="/social/new" className="du-btn du-btn-sm min-h-11">
                Choose a property
              </Link>
              <p className="text-xs text-base-content/75">
                Example artwork with a sample photo
              </p>
            </div>
          </>
        )}
      </div>
      {ready.length > 0 && (
        <p className="text-sm text-base-content/75">
          Choose a property to preview a post or continue its saved design.
        </p>
      )}
    </section>
  );
}
