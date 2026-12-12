"use client";

import Link from "next/link";
import { CreateAnother } from "@/components/properties/PropertyContext";
import { PostDetails } from "./PostDetails";
import { SizeReview } from "./SizeReview";
import { useSocialOutput } from "./useSocialOutput";
import {
  campaignError,
  hasCampaign,
  suggestedCaption,
} from "@/lib/collateral/social/campaign";
import { recordActivity } from "@/lib/social/activity";

import { socialSavePayload } from "@/lib/collateral/social/savePayload";
import { useCallback, useMemo, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  ArrowLeft,
  Check,
  Circle,
  Download,
  Eye,
  Copy,
  Share2,
  PanelsTopLeft,
  LayoutGrid,
  Pencil,
  Image,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Redo2,
  Save,
  Type,
  BadgeCheck,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { SocialPostExportCapture } from "@/components/collateral/social/SocialPostExportCapture";
import { SocialPostLayerPanel } from "@/components/collateral/social/SocialPostLayerPanel";
import { SocialPostPreviewStage } from "@/components/collateral/social/SocialPostPreviewStage";
import {
  captureSocialPostPng,
  waitForSocialPostExportCanvas,
} from "@/lib/collateral/social/captureSocialPostPng";
import { UnsavedListingGuard } from "@/components/listings/UnsavedListingGuard";
import {
  socialPostContentKey,
  socialPostDraftReducer,
  type SocialPostDocumentUpdate,
} from "./socialPostDraft";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SOCIAL_POST_FORMATS,
  SOCIAL_POST_VARIANT_IDS,
  type SocialPostVariantId,
} from "@/lib/collateral/social/formats";
import { mergeAgencyBrandIntoSocialPostsDocument } from "@/lib/collateral/mergeAgencyBrand";
import { ensureSocialPostsDocument } from "@/lib/collateral/social/normalizeSocialDocument";
import { getLayersForVariant } from "@/lib/collateral/social/variantLayers";
import type { SocialPostsDocumentJson } from "@/lib/collateral/templates/types";
import {
  getBrandAdvancedCssVars,
  resolveBrandAdvanced,
} from "@/lib/branding/advanced";
import {
  resolveBodyFontFamily,
  resolveHeadingFontFamily,
} from "@/lib/branding/google-fonts";
import { resolveCollateralGalleryUrls } from "@/lib/listings/collateralImages";
import type { Agency, CollateralItem, Listing } from "@/lib/types";

type Props = {
  listing: Listing;
  agency: Agency;
  collateral: CollateralItem;
};

export function SocialPostsEditor({
  listing,
  agency,
  collateral: initialCollateral,
}: Props) {
  const [collateral, setCollateral] = useState(initialCollateral);
  const [draft, dispatch] = useReducer(
    socialPostDraftReducer,
    initialCollateral,
    (item) => ({
      document: ensureSocialPostsDocument(
        item.document_json as SocialPostsDocumentJson,
      ),
      past: [],
      future: [],
    }),
  );
  const document = draft.document;
  const [savedContent, setSavedContent] = useState(() =>
    socialPostContentKey(document),
  );
  const output = useSocialOutput(collateral.id, listing, document);
  const {
    clear: clearOutput,
    setProgress: setExportProgress,
    setError: setExportError,
  } = output;
  const [review, setReview] = useState(false);
  const [compact, setCompact] = useState(false);
  const retryShare = useRef(false);
  const [retryVariants, setRetryVariants] = useState<SocialPostVariantId[]>([]);
  const operation = useRef(false);
  const preparedImages = useRef(new Map<SocialPostVariantId, Blob>());
  const clearPendingDownloads = useCallback(() => {
    preparedImages.current.clear();
    setRetryVariants([]);
    clearOutput();
  }, [clearOutput]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editingSection, setEditingSection] = useState<
    "post" | "photos" | "wording" | "branding"
  >("post");
  const dirty = socialPostContentKey(document) !== savedContent;
  const changeDocument = useCallback(
    (update: SocialPostDocumentUpdate) => {
      if (operation.current) return;
      clearPendingDownloads();
      dispatch({ type: "edit", update });
    },
    [clearPendingDownloads],
  );
  const replaceDocument = useCallback((next: SocialPostsDocumentJson) => {
    dispatch({ type: "replace", document: next });
    setSavedContent(socialPostContentKey(next));
    setSaveError(null);
  }, []);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [exportingVariant, setExportingVariant] = useState<
    SocialPostVariantId | "all" | null
  >(null);
  const [exportCapture, setExportCapture] = useState<{
    variantId: SocialPostVariantId;
    document: SocialPostsDocumentJson;
  } | null>(null);
  const exportCaptureRootRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const controlsRef = useRef<HTMLElement>(null);

  const documentWithLiveBrand = useMemo(
    () => mergeAgencyBrandIntoSocialPostsDocument(agency, document),
    [agency, document],
  );

  const activeVariantId = document.active_variant_id;

  const backgroundOptions = useMemo(
    () => resolveCollateralGalleryUrls(listing, "social_posts"),
    [listing],
  );

  const agencySlice = documentWithLiveBrand.agency;
  const headingFontId =
    agencySlice.heading_font_family || agencySlice.font_family || "fraunces";
  const bodyFontId =
    agencySlice.body_font_family || agencySlice.font_family || "inter";
  const headingFontFileUrl = agencySlice.heading_font_file_url || null;
  const bodyFontFileUrl =
    agencySlice.body_font_file_url || agencySlice.font_file_url || null;
  const headingFontFamily = resolveHeadingFontFamily(
    headingFontId,
    headingFontFileUrl,
  );
  const bodyFontFamily = resolveBodyFontFamily(bodyFontId, bodyFontFileUrl);
  const brandAdvanced = resolveBrandAdvanced({
    primary_colour: agencySlice.primary_colour,
    text_colour: agencySlice.text_colour,
    brand_advanced_json: agencySlice.brand_advanced ?? null,
  });

  const previewStyle = {
    ["--collateral-heading-font" as string]: headingFontFamily,
    ["--collateral-body-font" as string]: bodyFontFamily,
    ["--collateral-primary" as string]: agencySlice.primary_colour,
    ...getBrandAdvancedCssVars(brandAdvanced),
  };

  function confirmReplacement() {
    const saved = collateral.document_json as SocialPostsDocumentJson;
    const changed =
      (saved.campaign?.kind ?? "classic") !==
      (document.campaign?.kind ?? "classic");
    if (!changed || (saved.campaign && !saved.revision && !saved.exports))
      return true;
    return window.confirm(
      "Replace this property's saved design? You can only keep one design for this property. Cancel to continue editing without saving.",
    );
  }

  const persistDocument = useCallback(
    async (next: SocialPostsDocumentJson) => {
      const response = await fetch(`/api/collateral/${collateral.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          socialSavePayload(
            next,
            ensureSocialPostsDocument(
              collateral.document_json as SocialPostsDocumentJson,
            ),
          ),
        ),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to save");
      }

      const saved = payload.collateral as CollateralItem;
      const savedDocument = ensureSocialPostsDocument(
        saved.document_json as SocialPostsDocumentJson,
      );
      setCollateral(saved);
      replaceDocument(savedDocument);
      return savedDocument;
    },
    [collateral.id, collateral.document_json, replaceDocument],
  );

  const saveDocument = useCallback(
    async (next: SocialPostsDocumentJson) => {
      if (operation.current) return;
      operation.current = true;
      setExportError("");
      setSaving(true);
      setSaveError(null);
      try {
        await persistDocument(next);
        toast.success("Saved");
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to save";
        setSaveError(message);
        toast.error(message);
      } finally {
        setSaving(false);
        operation.current = false;
      }
    },
    [persistDocument, setExportError],
  );

  function handleVariantChange(variantId: SocialPostVariantId) {
    if (operation.current) return;
    recordActivity("format", "editor", variantId);
    clearPendingDownloads();
    dispatch({
      type: "navigate",
      update: (current) => ({
        ...current,
        active_variant_id: variantId,
        layers: getLayersForVariant(current, variantId),
      }),
    });
  }

  async function handleSave() {
    if (!confirmReplacement()) return;
    clearPendingDownloads();
    output.discardFailedSync();
    await saveDocument(document);
  }

  async function handleRegenerate() {
    if (operation.current) return;
    if (
      !window.confirm(
        "Restore the original designs? This replaces your edits in all three formats.",
      )
    ) {
      return;
    }

    operation.current = true;
    clearPendingDownloads();
    output.discardFailedSync();
    setGenerating(true);
    try {
      const response = await fetch(
        `/api/collateral/${collateral.id}/generate`,
        {
          method: "POST",
          headers: {
            "X-Social-Revision":
              (collateral.document_json as SocialPostsDocumentJson).revision ??
              "initial",
          },
        },
      );
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to regenerate");
      }

      setCollateral(payload.collateral as CollateralItem);
      replaceDocument(
        ensureSocialPostsDocument(
          payload.collateral.document_json as SocialPostsDocumentJson,
        ),
      );
      toast.success("Original designs restored");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to regenerate",
      );
    } finally {
      setGenerating(false);
      operation.current = false;
    }
  }

  async function renderImage(
    variant: SocialPostVariantId,
    savedDocument: SocialPostsDocumentJson,
  ) {
    const exportDocument = mergeAgencyBrandIntoSocialPostsDocument(
      agency,
      savedDocument,
    );

    flushSync(() =>
      setExportCapture({ variantId: variant, document: exportDocument }),
    );
    try {
      const canvas = await waitForSocialPostExportCanvas(
        () => exportCaptureRootRef.current,
      );
      return await captureSocialPostPng(canvas, variant);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Please try again.";
      throw new Error(
        `Could not prepare ${SOCIAL_POST_FORMATS[variant].label}. ${message}`,
      );
    } finally {
      setExportCapture(null);
    }
  }

  function showCorrection() {
    const titleMissing = coordinated && !document.layers.title.text.trim();
    setEditingSection(titleMissing ? "wording" : "post");
    setCompact(true);
    requestAnimationFrame(() =>
      controlsRef.current?.scrollIntoView?.({ block: "nearest" }),
    );
  }

  async function exportVariants(
    variants: SocialPostVariantId[],
    resume = false,
    share = false,
  ) {
    if (operation.current || output.syncing) return;
    const issue = campaignError(document);
    if (issue) {
      showCorrection();
      setExportError(issue);
      return;
    }
    if (!confirmReplacement()) return;
    operation.current = true;
    if (!resume) clearPendingDownloads();
    output.discardFailedSync();
    setExportingVariant(variants.length === 1 ? variants[0] : "all");
    setExportError("");
    setRetryVariants([]);
    let completed = 0;
    const previous = preparedImages.current.size;
    try {
      const saved = await persistDocument(document);
      for (const variant of variants) {
        setExportProgress(
          `Preparing ${variant} image (${previous + completed + 1} of ${previous + variants.length})…`,
        );
        preparedImages.current.set(variant, await renderImage(variant, saved));
        completed++;
      }
      await output.deliver(saved, preparedImages.current, share);
      preparedImages.current.clear();
    } catch (error) {
      retryShare.current = share;
      setRetryVariants(
        completed === variants.length ? variants : variants.slice(completed),
      );
      setExportProgress("");
      setExportError(
        error instanceof Error ? error.message : "Unable to download images",
      );
      recordActivity("render_error", "editor");
    } finally {
      setExportingVariant(null);
      operation.current = false;
    }
  }

  const busy = saving || generating || exportingVariant != null;

  const activeFormat = SOCIAL_POST_FORMATS[activeVariantId];
  const coordinated = hasCampaign(document);
  const previewProps = {
    document: documentWithLiveBrand,
    activeVariantId,
    previewStyle,
    fonts: {
      heading_font_family: headingFontId,
      body_font_family: bodyFontId,
      heading_font_file_url: headingFontFileUrl,
      body_font_file_url: bodyFontFileUrl,
    },
    measureFonts: { headingFontFamily, bodyFontFamily },
    onVariantChange: handleVariantChange,
  };
  const editorSections = [
    {
      id: "post",
      label: "Post",
      icon: PanelsTopLeft,
      title: "Prepare your post",
      hint: "",
    },
    {
      id: "photos",
      label: "Photos",
      icon: Image,
      title: "Choose your photos",
      hint: "Start with a great property photo. Your branding is already in place.",
    },
    {
      id: "wording",
      label: "Wording",
      icon: Type,
      title: "Make it your own",
      hint: "Keep it short. Your changes appear in the preview as you type.",
    },
    {
      id: "branding",
      label: "Branding",
      icon: BadgeCheck,
      title: "Add the finishing touches",
      hint: "Your agency branding, with an optional agent introduction.",
    },
  ] as const;
  function selectSection(id: typeof editingSection) {
    setEditingSection(id);
    setCompact(true);
    if (window.innerWidth < 1024)
      requestAnimationFrame(() =>
        previewRef.current?.scrollIntoView?.({ block: "start" }),
      );
  }
  const selectedSection = editorSections.find(
    (section) => section.id === editingSection,
  )!;

  return (
    <div
      data-theme="staypack-workspace"
      className="min-w-0 text-base-content -mt-5 lg:-mt-7"
    >
      <UnsavedListingGuard
        dirty={dirty}
        description="Your social post has unsaved changes. Save your draft or download the post before leaving."
      />
      <header className="mb-3 flex items-center justify-between gap-1">
        <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
          <Link
            href="/social"
            aria-label="Back to social media"
            className="du-btn du-btn-sm du-btn-ghost du-btn-square min-h-11 min-w-11"
            inert={busy}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg font-semibold sm:text-2xl">
              {listing.property_address || "Social post"}
            </h1>
            <Link
              href={`/social/${collateral.id}/property`}
              inert={busy}
              className="inline-flex items-center gap-1 text-xs text-primary underline-offset-4 hover:underline"
            >
              <Pencil className="size-3" />
              Edit details/photos
            </Link>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <span
            role="status"
            className="sr-only items-center gap-1.5 text-xs text-base-content/75 md:not-sr-only md:flex"
          >
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : dirty ? (
              <Circle className="size-2 fill-current" aria-hidden="true" />
            ) : (
              <Check className="size-3.5" aria-hidden="true" />
            )}
            {saving
              ? "Saving…"
              : generating
                ? "Restoring design…"
                : exportingVariant
                  ? "Preparing download…"
                  : dirty
                    ? "Unsaved changes"
                    : "All changes saved"}
          </span>
          <button
            type="button"
            className="du-btn du-btn-sm du-btn-ghost min-h-11"
            onClick={handleSave}
            aria-label="Save draft"
            disabled={busy || output.syncing || !dirty}
          >
            <Save className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Save draft</span>
            {dirty && (
              <span className="size-2 rounded-full bg-primary md:hidden" />
            )}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="More post actions"
                  className="du-btn du-btn-sm du-btn-ghost du-btn-square min-h-11 min-w-11"
                  disabled={busy || output.syncing}
                >
                  <MoreHorizontal className="size-5" aria-hidden="true" />
                </button>
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() =>
                  void exportVariants([...SOCIAL_POST_VARIANT_IDS])
                }
                disabled={busy || output.syncing}
              >
                <Download className="size-4" /> Download all 3 formats
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={handleRegenerate}
                disabled={busy || output.syncing}
              >
                <RefreshCw className="size-4" /> Restore original designs
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {review && (
        <SizeReview
          preview={previewProps}
          onClose={() => setReview(false)}
          onExport={(sizes) => void exportVariants(sizes)}
        />
      )}
      {saveError ? (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-error p-4 text-sm text-error-content"
        >
          <p>Draft not saved: {saveError}. Your edits are still here.</p>
          <button
            type="button"
            className="du-btn du-btn-sm min-h-11"
            disabled={busy}
            onClick={handleSave}
          >
            Try saving again
          </button>
        </div>
      ) : null}

      <fieldset
        disabled={busy}
        aria-busy={busy}
        className="min-w-0 rounded-2xl border border-base-300 bg-base-100 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]"
      >
        <legend className="sr-only">Social post editor</legend>
        <section
          ref={previewRef}
          aria-label="Post preview"
          className="sticky top-16 z-10 min-w-0 max-lg:[@media(max-height:700px)]:static scroll-mt-16 self-start overflow-hidden rounded-t-2xl border-b border-base-300 bg-base-100 lg:top-4 lg:rounded-l-2xl lg:rounded-tr-none lg:border-b-0"
        >
          <div className="flex items-center justify-between border-b border-base-300 px-2 sm:px-4">
            <button
              type="button"
              className="du-btn du-btn-sm du-btn-ghost min-h-11 text-xs sm:text-sm"
              onClick={() => setReview(true)}
              disabled={busy || output.syncing}
            >
              <LayoutGrid className="size-4" />
              Review sizes
            </button>
            <div className="flex gap-1" role="group" aria-label="Edit history">
              <button
                type="button"
                className="du-btn du-btn-sm du-btn-ghost min-h-11 px-2 lg:hidden"
                onClick={() => {
                  setCompact(!compact);
                  previewRef.current?.scrollIntoView?.({ block: "start" });
                }}
              >
                <Eye className="size-4" />
                {compact ? "Preview" : "Edit"}
              </button>
              <button
                type="button"
                className="du-btn du-btn-sm du-btn-ghost du-btn-square min-h-11 min-w-11"
                aria-label="Undo last edit"
                title="Undo last edit"
                disabled={busy || !draft.past.length}
                onClick={() => {
                  clearPendingDownloads();
                  dispatch({ type: "undo" });
                }}
              >
                <Undo2 className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="du-btn du-btn-sm du-btn-ghost du-btn-square min-h-11 min-w-11"
                aria-label="Redo edit"
                title="Redo edit"
                disabled={busy || !draft.future.length}
                onClick={() => {
                  clearPendingDownloads();
                  dispatch({ type: "redo" });
                }}
              >
                <Redo2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div
            className={cn(
              compact
                ? "h-[clamp(14rem,34svh,17rem)]"
                : "h-[clamp(13rem,calc(100svh-18rem),28rem)]",
              "lg:h-[clamp(20rem,calc(100dvh-15rem),46rem)]",
            )}
          >
            <SocialPostPreviewStage {...previewProps} />
          </div>
        </section>

        <aside
          ref={controlsRef}
          aria-label="Customize post"
          className="max-lg:[&_:is(input,textarea,button,summary)]:scroll-mt-[min(28rem,52svh)] [&_:is(input,textarea,button,summary)]:scroll-mb-28 scroll-mt-20 min-w-0 lg:border-l lg:border-base-300"
        >
          <div
            role="tablist"
            aria-label="Customize your post"
            className="grid grid-cols-4 border-b border-base-300 px-1"
          >
            {editorSections.map(({ id, label, icon: Icon }, index) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`social-tab-${id}`}
                aria-controls={`social-panel-${id}`}
                aria-selected={editingSection === id}
                tabIndex={editingSection === id ? 0 : -1}
                onClick={() => selectSection(id)}
                onKeyDown={(event) => {
                  const next =
                    event.key === "ArrowRight"
                      ? (index + 1) % editorSections.length
                      : event.key === "ArrowLeft"
                        ? (index + editorSections.length - 1) %
                          editorSections.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? editorSections.length - 1
                            : null;
                  if (next == null) return;
                  event.preventDefault();
                  selectSection(editorSections[next].id);
                  window.document
                    .getElementById(`social-tab-${editorSections[next].id}`)
                    ?.focus();
                }}
                className={cn(
                  "flex min-h-12 items-center justify-center gap-1 border-b-2 text-xs sm:text-sm lg:text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary",
                  editingSection === id
                    ? "border-primary text-primary"
                    : "border-transparent text-base-content/75 hover:text-base-content",
                )}
              >
                <Icon
                  className="hidden size-3.5 sm:inline"
                  aria-hidden="true"
                />
                {label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`social-panel-${editingSection}`}
            aria-labelledby={`social-tab-${editingSection}`}
            tabIndex={0}
            className="p-4 outline-offset-[-2px] sm:p-5"
          >
            {editingSection === "post" ? (
              <PostDetails
                document={documentWithLiveBrand}
                previewStyle={previewStyle}
                lease={listing.listing_purpose === "lease"}
                onChange={(change) => {
                  setCompact(true);
                  changeDocument(change);
                }}
              />
            ) : (
              <>
                <h2 className="text-lg font-semibold tracking-tight">
                  {selectedSection.title}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-base-content/75">
                  {selectedSection.hint}
                </p>
                <div className="my-3 flex flex-wrap items-center gap-2 text-xs text-base-content/75">
                  <span className="du-badge du-badge-sm du-badge-outline">
                    {activeFormat.label}
                  </span>{" "}
                  {coordinated && editingSection !== "photos"
                    ? "Shared across all sizes"
                    : "Photos & styling for this format"}
                </div>
                {editingSection !== "photos" && !coordinated ? (
                  <p className="mb-4 text-xs leading-relaxed text-base-content/75">
                    {editingSection === "wording"
                      ? "Text and property details update all 3 formats. Show/hide and layout choices apply only to this format."
                      : "Agent contact details update all 3 formats. Logo and appearance choices apply only to this format."}
                  </p>
                ) : null}
                <SocialPostLayerPanel
                  document={documentWithLiveBrand}
                  listing={listing}
                  backgroundOptions={backgroundOptions}
                  onChange={changeDocument}
                  section={editingSection}
                />
              </>
            )}
          </div>
        </aside>
      </fieldset>

      {!busy && (
        <div
          className="mt-6 [&_a]:scroll-mb-32"
          onFocus={(event) =>
            event.target.scrollIntoView?.({ block: "nearest" })
          }
        >
          <CreateAnother listingId={listing.id} />
        </div>
      )}

      <footer className="sticky bottom-0 z-20 -mx-1 mt-3 space-y-2 border-t border-base-300 bg-base-100 px-1 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:mx-0 sm:rounded-xl sm:border sm:px-4">
        {output.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-error/10 p-2 text-sm"
          >
            <p>{output.error}</p>
            {retryVariants.length > 0 && (
              <button
                className="du-btn du-btn-sm"
                type="button"
                disabled={busy}
                onClick={() =>
                  void exportVariants(retryVariants, true, retryShare.current)
                }
              >
                Retry remaining downloads
              </button>
            )}
          </div>
        )}
        {output.syncError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning/15 p-2 text-sm"
          >
            <p>Library sync failed. {output.syncError}</p>
            <button
              className="du-btn du-btn-sm min-h-11"
              type="button"
              disabled={busy}
              onClick={() => void output.sync()}
            >
              Retry sync
            </button>
          </div>
        )}
        <div
          aria-live="polite"
          className="flex flex-wrap items-center gap-x-3 text-xs empty:hidden"
        >
          {output.progress && <span>{output.progress}</span>}
          {output.syncing && <span>Syncing to library…</span>}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            className="du-btn du-btn-sm min-h-11 flex-1 min-w-0 px-1 max-sm:whitespace-normal text-xs sm:flex-none sm:px-4 sm:text-sm"
            disabled={
              busy ||
              !(document.campaign?.caption ?? suggestedCaption(document)).trim()
            }
            onClick={() => {
              if (campaignError(document)) showCorrection();
              void output.copyCaption();
            }}
          >
            {output.copied ? (
              <Check className="size-4" />
            ) : (
              <Copy className="hidden size-4 sm:block" />
            )}
            {output.copied ? "Copied" : "Copy caption"}
          </button>
          <div className="hidden flex-1 text-center text-xs text-base-content/75 lg:block">
            Downloading saves your draft
          </div>
          <button
            type="button"
            className="du-btn du-btn-sm min-h-11 px-2 text-xs sm:ml-auto sm:px-4 sm:text-sm"
            disabled={busy || output.syncing}
            onClick={() => void exportVariants([...SOCIAL_POST_VARIANT_IDS])}
          >
            <span className="hidden sm:inline">Download all 3</span>
            <span className="sm:hidden">ZIP · 3</span>
          </button>
          {output.shareSupported && (
            <button
              type="button"
              className={cn(
                "du-btn du-btn-sm min-h-11 min-w-11 px-1 sm:px-3",
                output.shareFile && "du-btn-primary",
              )}
              aria-label={output.shareFile ? "Share now" : "Prepare to share"}
              disabled={busy || (!output.shareFile && output.syncing)}
              onClick={() =>
                output.shareFile
                  ? void output.shareNow()
                  : void exportVariants([activeVariantId], false, true)
              }
            >
              <Share2 className="size-4" />
              <span
                className={
                  output.shareFile ? "text-xs sm:text-sm" : "hidden sm:inline"
                }
              >
                {output.shareFile ? "Share now" : "Share"}
              </span>
            </button>
          )}
          <button
            type="button"
            aria-label="Save image"
            className={cn(
              "du-btn min-h-11 flex-1 min-w-0 max-sm:whitespace-normal px-1 text-xs sm:flex-none sm:px-5 sm:text-sm",
              !output.shareFile && "du-btn-primary",
            )}
            onClick={() => void exportVariants([activeVariantId])}
            disabled={busy || output.syncing}
          >
            {exportingVariant ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="hidden size-4 sm:block" />
            )}
            {exportingVariant ? "Preparing…" : "Save image"}
          </button>
        </div>
      </footer>

      <div
        ref={exportCaptureRootRef}
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 -z-10 opacity-0"
      >
        {exportCapture ? (
          <SocialPostExportCapture
            variantId={exportCapture.variantId}
            document={exportCapture.document}
            previewStyle={previewStyle}
            fonts={{
              heading_font_family: headingFontId,
              body_font_family: bodyFontId,
              heading_font_file_url: headingFontFileUrl,
              body_font_file_url: bodyFontFileUrl,
            }}
            measureFonts={{
              headingFontFamily,
              bodyFontFamily,
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
