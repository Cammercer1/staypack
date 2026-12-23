"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Crop, Check, ImageIcon, Loader2, Star, Upload, X } from "lucide-react";
import { IMAGE_UPLOAD_TYPES } from "@/lib/storage/uploadPolicy";
import { photoDate } from "@/lib/listings/photoGroups";
import type { ProposalWorkspace } from "@/lib/digital-proposals/workspace";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { UnsavedListingGuard } from "@/components/listings/UnsavedListingGuard";
import type { ProposalPhotoSelection } from "@/lib/digital-proposals/photos";
import { MAX_LANDING_IMAGES } from "@/lib/listings/collateralImageLimits";
import { usePhotoWatermarks, type PhotoReview } from "@/components/listings/usePhotoWatermarks";
import { photoFrameStyle, type PhotoFrame } from "@/lib/digital-proposals/photoFrames";
import { PhotoFrameEditor, suggestedFrame } from "./PhotoFrameEditor";
import { cn } from "@/lib/utils";

const MAX_PHOTOS = MAX_LANDING_IMAGES;
const uniquePhotos = (photos: string[]) => [...new Set(photos.map(photo => photo.trim()).filter(Boolean))];

function initialSelection(value: ProposalPhotoSelection): ProposalPhotoSelection {
  const gallery = uniquePhotos(value.gallery);
  const heroImageUrl = value.heroImageUrl.trim() || gallery[0] || "";
  if (heroImageUrl && !gallery.includes(heroImageUrl)) gallery.unshift(heroImageUrl);
  const limited = gallery.slice(0, MAX_PHOTOS);
  if (heroImageUrl && !limited.includes(heroImageUrl)) limited[MAX_PHOTOS - 1] = heroImageUrl;
  const frames = value.frames?.filter(frame => limited.includes(frame.imageUrl));
  return { heroImageUrl, gallery: limited, ...(frames?.length && { frames }) };
}

export type ProposalPhotoPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availablePhotos: string[];
  photoHistory?: ProposalWorkspace["photoHistory"];
  value: ProposalPhotoSelection;
  onSave: (selection: ProposalPhotoSelection) => Promise<boolean>;
  onUpload?: (files: File[]) => Promise<{ urls: string[]; error?: string }>;
  coverFirst?: boolean;
  review?: PhotoReview;
  disabled?: boolean;
  error?: string;
  coverPageIncluded?: boolean;
};

/** Mount for each opening so Cancel discards this modal's unsaved choices. */
export function ProposalPhotoPicker({ open, onOpenChange, availablePhotos, photoHistory, value, onSave, onUpload, coverFirst = false, review: suppliedReview, disabled = false, error, coverPageIncluded = true }: ProposalPhotoPickerProps) {
  const [initial] = useState(() => initialSelection(value));
  const [selection, setSelection] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const frames = selection.frames ?? [];
  const frameFor = (photo: string) => frames.find(frame => frame.imageUrl === photo);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploads, setUploads] = useState<string[]>([]);
  const [showOlder, setShowOlder] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const photoPanel = useRef<HTMLDivElement>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const pending = useRef(false);
  const helpId = useId();
  const limitId = useId();
  // The picker order is independent of the gallery order in the proposal and PDF.
  const pinned = coverFirst ? selection.heroImageUrl : "";
  const options = useMemo(() => uniquePhotos([pinned, ...uploads, ...availablePhotos, ...value.gallery, value.heroImageUrl]), [pinned, uploads, availablePhotos, value.gallery, value.heroImageUrl]);
  const older = options.filter(url => url !== pinned && photoHistory?.[url]?.older && !initial.gallery.includes(url));
  const photos = options.filter(url => !older.includes(url));
  if (showOlder) photos.push(...older);
  const visibleReview = usePhotoWatermarks(open && onUpload ? [...selection.gallery, ...photos] : []);
  const review = onUpload ? visibleReview : suppliedReview;
  const flagged = selection.gallery.filter(photo => review?.marks.has(photo) && !frameFor(photo));
  const blocked = disabled || saving || uploading;
  const full = selection.gallery.length >= MAX_PHOTOS;
  const dirty = !saved && (editing !== null || JSON.stringify(selection) !== JSON.stringify(initial));
  const valid = Boolean(selection.heroImageUrl) && selection.gallery.includes(selection.heroImageUrl) && selection.gallery.length <= MAX_PHOTOS;

  function chooseCover(photo: string) {
    if (blocked || pending.current || (full && !selection.gallery.includes(photo))) return;
    setSaveError(null);
    setSelection(current => ({ ...current, heroImageUrl: photo, gallery: current.gallery.includes(photo) ? current.gallery : [...current.gallery, photo] }));
  }

  function toggleGallery(photo: string) {
    if (blocked || pending.current || photo === selection.heroImageUrl) return;
    setSaveError(null);
    if (selection.gallery.includes(photo)) {
      updateFrames(frames.filter(frame => frame.imageUrl !== photo), selection.gallery.filter(url => url !== photo));
    } else if (!full) {
      setSelection({ ...selection, gallery: [...selection.gallery, photo] });
    }
  }

  function updateFrames(next: PhotoFrame[], gallery = selection.gallery) {
    setSelection({ heroImageUrl: selection.heroImageUrl, gallery, ...(next.length && { frames: next }) });
    setSaveError(null);
  }

  async function upload(files: File[]) {
    if (!onUpload || blocked || pending.current || !files.length) return;
    const remaining = MAX_PHOTOS - selection.gallery.length;
    if (files.length > remaining) {
      setSaveError(`Room for ${remaining} more. Choose fewer photos or deselect some first.`);
      return;
    }
    pending.current = true;
    setUploading(true);
    setSaveError(null);
    try {
      const { urls, error } = await onUpload(files);
      if (photoPanel.current) photoPanel.current.scrollTop = 0;
      if (urls.length) {
        setUploads(current => [...urls, ...current]);
        setSelection(current => ({ ...current, heroImageUrl: current.heroImageUrl || urls[0],
          gallery: uniquePhotos([...current.gallery, ...urls]) }));
      }
      if (error) setSaveError(error);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : "Unable to upload photos. Try again.");
    } finally {
      pending.current = false;
      setUploading(false);
    }
  }

  async function save() {
    if (blocked || pending.current || !valid) return;
    pending.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      if (await onSave(structuredClone(selection))) {
        setSaved(true);
        onOpenChange(false);
      } else {
        setSaveError("Couldn’t save photos. Your choices are kept. Try again.");
      }
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : "Couldn’t save photos. Your choices are kept. Try again.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <>
    <UnsavedListingGuard dirty={open && (dirty || uploading)} description="Your photo changes aren’t saved. Stay to save, or discard them and leave." />
    <Dialog open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next); }}>
      <DialogContent data-theme="staypack-workspace" showCloseButton={false} aria-busy={saving || uploading} className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-2xl bg-base-100 p-0 text-base-content sm:max-w-3xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-base-300 p-5 sm:px-6">
          <div>
            <DialogTitle className="text-xl leading-tight">Proposal photos</DialogTitle>
            <DialogDescription className={onUpload ? "sr-only" : "mt-2 text-sm text-base-content/80"}>{onUpload
              ? "Choose a cover and photos for this proposal."
              : "The cover appears on the digital proposal’s cover page. Other photos appear only in template photo sections or supported PDF layouts."}</DialogDescription>
          </div>
          <DialogClose disabled={saving || uploading} aria-label="Cancel photo changes" className="du-btn du-btn-sm du-btn-ghost du-btn-circle size-11 shrink-0"><X className="size-4" aria-hidden="true" /></DialogClose>
        </div>
        <div ref={photoPanel} className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {onUpload && <div className="mb-4 flex flex-wrap items-center gap-2">
            <input ref={fileInput} type="file" hidden multiple accept={IMAGE_UPLOAD_TYPES.join(",")} aria-label="Choose photos to upload"
              onChange={event => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                void upload(files);
              }} />
            <button type="button" disabled={blocked || full} onClick={() => fileInput.current?.click()}
              className="du-btn du-btn-sm du-btn-outline min-h-11 w-full sm:w-auto">
              {uploading ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
              {uploading ? "Uploading…" : "Upload photos"}
            </button>
            <p role="status" className="min-w-36 flex-1 text-sm text-base-content/80">{uploads.length
              ? `${uploads.length} added to the property library. Save to apply your selection.`
              : "Uploads stay in the property library even if you cancel."}</p>
          </div>}
          {!coverPageIncluded && <p className="mb-4 rounded-lg bg-base-200 px-3 py-2 text-sm">Turn on the cover page in Edit pages to show your cover photo.</p>}
          {photos.length ? <>
            <div className="mb-4 space-y-2">
              <p role="status" aria-label="Selected proposal photos" className="text-sm font-medium">{selection.gallery.length} of {MAX_PHOTOS} photos selected</p>
              <p id={helpId} className="text-sm text-base-content/80">{selection.heroImageUrl ? "Choose another cover before removing the current one." : "Choose a cover to save your photos. Check that past photos still show the property accurately."}</p>
              {full && <p id={limitId} className="rounded-lg bg-base-200 px-3 py-2 text-sm">{MAX_PHOTOS}-photo limit reached. Deselect a photo before choosing another.</p>}
              {uniquePhotos(value.gallery).length > MAX_PHOTOS && <p className="text-sm text-base-content/70">Selection reduced to {MAX_PHOTOS} photos, keeping your cover. Review before saving.</p>}
            </div>
            {review?.scanning && <p className="mb-4 text-sm text-base-content/70">Checking for repeated corner watermarks…</p>}
            {flagged.length > 0 && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-base-200 p-4">
              <div className="min-w-40 flex-1">
                <p className="font-semibold">Possible watermark on {flagged.length} selected {flagged.length === 1 ? "photo" : "photos"}</p>
                <p className="mt-1 text-xs leading-relaxed text-base-content/70">Use a cleared original if available. Review the suggested crop before saving.</p>
              </div>
              <button type="button" disabled={blocked} className="du-btn du-btn-sm min-h-11" onClick={() => setEditing(flagged[0])}><Crop size={16} />Review frames</button>
            </div>}
            {Boolean(review?.unchecked) && <p className="mb-4 text-xs text-base-content/70">Couldn’t check every photo. You can still frame selected photos manually.</p>}
            {frames.length > 0 && <div className="mb-3 flex items-center justify-between gap-3 text-sm">
              <p>{frames.length} {frames.length === 1 ? "photo" : "photos"} framed for this proposal</p>
              <button type="button" className="du-btn du-btn-ghost du-btn-sm" disabled={blocked} onClick={() => updateFrames([])}>Clear frames</button>
            </div>}
            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {photos.map((photo, index) => {
                const frame = frameFor(photo);
                const marked = review?.marks.has(photo);
                const cover = photo === selection.heroImageUrl;
                const included = selection.gallery.includes(photo);
                const atLimit = full && !included;
                return <article key={photo} aria-label={`Photo ${index + 1}`} className={cn("du-card du-card-border min-w-0 overflow-hidden bg-base-100", cover && "border-primary")}>
                  <figure className="relative aspect-[4/3] overflow-hidden bg-base-200">
                    <PhotoThumbnail src={photo} index={index} frame={frame} />
                    {photoHistory?.[photo] && <span className="absolute bottom-1 left-1 rounded-md bg-neutral px-2 py-1 text-xs text-neutral-content">{photoDate(photoHistory[photo].date)}</span>}
                    {(marked || frame) && <span className="absolute top-2 left-2 rounded-full bg-black/75 px-2 py-1 text-xs font-medium text-white">{frame ? "Framed" : "Check logo"}</span>}
                  </figure>
                  <div className="du-card-body gap-2 p-3">
                    <div className="flex min-h-10 flex-wrap items-center justify-between gap-1">
                      <p className="text-sm font-medium">Photo {index + 1}</p>
                      {included && <button type="button" disabled={blocked} className="du-btn du-btn-ghost du-btn-sm min-h-10 px-1.5" aria-label={`Frame photo ${index + 1}`} onClick={() => setEditing(photo)}>
                        <Crop size={15} aria-hidden="true" />{frame ? "Adjust" : "Frame"}
                      </button>}
                    </div>
                    <button type="button" disabled={blocked || atLimit} aria-pressed={cover} aria-label={cover ? `Photo ${index + 1} is the cover photo` : `Make photo ${index + 1} the cover`} aria-describedby={atLimit ? limitId : undefined} className={cn("du-btn du-btn-sm min-h-11 h-auto w-full whitespace-normal py-2", cover ? "du-btn-primary" : "du-btn-outline")} onClick={() => chooseCover(photo)}>
                      {cover ? <Check className="size-4 shrink-0" aria-hidden="true" /> : <Star className="size-4 shrink-0" aria-hidden="true" />}{cover ? "Cover photo" : "Make cover"}
                    </button>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" className="du-checkbox du-checkbox-sm" aria-label={`Select photo ${index + 1}`} aria-describedby={cover ? helpId : atLimit ? limitId : undefined} checked={included} disabled={blocked || cover || atLimit} onChange={() => toggleGallery(photo)} />
                      <span>Select photo</span>
                    </label>
                    {atLimit && <p className="text-xs text-base-content/70">Deselect a photo first.</p>}
                  </div>
                </article>;
              })}
            </div>
            {older.length > 0 && <button type="button" aria-expanded={showOlder} onClick={() => setShowOlder(current => !current)}
              className="du-btn du-btn-sm du-btn-ghost mt-3 min-h-11 w-full">
              {showOlder ? "Hide older photos" : `Show older photos (${older.length})`}
            </button>}
          </> : <div className="rounded-xl border border-dashed border-base-300 px-5 py-8 text-center">
            <ImageIcon className="mx-auto mb-3 size-7 text-base-content/60" aria-hidden="true" />
            <p className="font-medium">No property photos available</p>
            <p className="mt-2 text-sm text-base-content/80">{onUpload ? "Your first upload becomes the cover." : "Add photos to the property, then reopen this picker."}</p>
          </div>}
        </div>
        <div className="shrink-0 space-y-3 border-t border-base-300 p-4 sm:px-6">
          {(error || saveError) && <p role="alert" className="du-alert du-alert-error text-sm">{error || saveError}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose disabled={saving || uploading} className="du-btn du-btn-sm du-btn-ghost min-h-11 flex-1 sm:flex-none">Cancel</DialogClose>
            <button type="button" disabled={blocked || !valid} className="du-btn du-btn-sm du-btn-primary min-h-11 flex-1 sm:flex-none" onClick={() => void save()}>
              {saving && <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />}{saving ? "Saving photos…" : "Save photos"}
            </button>
          </div>
        </div>
        {editing && <PhotoFrameEditor number={photos.indexOf(editing) + 1} src={editing} disabled={blocked} current={frameFor(editing)}
          mark={review?.marks.get(editing)} onClose={() => setEditing(null)}
          others={review?.marks.has(editing) ? flagged.filter(url => url !== editing).map(url => suggestedFrame(url, review.marks.get(url))) : []}
          onApply={changes => {
            updateFrames([...frames.filter(frame => frame.imageUrl !== editing), ...changes]);
            setEditing(null);
          }} />}
      </DialogContent>
    </Dialog>
  </>;
}

function PhotoThumbnail({ src, index, frame }: { src: string; index: number; frame?: PhotoFrame }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="flex h-full w-full items-center justify-center gap-2 p-3 text-sm text-base-content/70"><ImageIcon className="size-4 shrink-0" aria-hidden="true" />Photo unavailable</span>
    // eslint-disable-next-line @next/next/no-img-element
    : <img src={src} style={photoFrameStyle(frame)} alt={`Property photo ${index + 1}`} loading={index < 3 ? "eager" : "lazy"} onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-cover" />;
}
