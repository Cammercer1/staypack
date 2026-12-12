"use client";

import { useState } from "react";
import { Monitor, Smartphone, Square, X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { photoFrameStyle, type PhotoFrame } from "@/lib/digital-proposals/photoFrames";
import type { Watermark } from "@/lib/listings/photoWatermarks";
import { cn } from "@/lib/utils";

const formats = [
  { name: "Desktop", icon: Monitor, size: "aspect-video w-full" },
  { name: "Phone", icon: Smartphone, size: "aspect-[9/16] h-full" },
  { name: "Gallery", icon: Square, size: "aspect-[4/3] h-full" },
];

export function suggestedFrame(imageUrl: string, mark?: Watermark): PhotoFrame {
  return { imageUrl, edge: mark?.corner.startsWith("top") ? "top" : "bottom", trim: mark?.trim ?? 18, focus: 50 };
}

export function PhotoFrameEditor({ number, src, current, mark, others, disabled, onClose, onApply }: {
  number: number; src: string; current?: PhotoFrame; mark?: Watermark; disabled: boolean;
  others: PhotoFrame[]; onClose: () => void; onApply: (frames: PhotoFrame[]) => void;
}) {
  const [frame, setFrame] = useState(() => current ?? suggestedFrame(src, mark));
  const [format, setFormat] = useState(formats[0]);
  const [failed, setFailed] = useState(false);
  const [batch, setBatch] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent data-theme="staypack-workspace" showCloseButton={false} className="flex max-h-[94dvh] flex-col gap-0 overflow-hidden rounded-2xl bg-base-100 p-0 text-base-content sm:max-w-3xl">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-base-300 p-4 sm:px-6">
        <div>
          <DialogTitle className="text-lg">Frame photo {number}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-base-content/70">
            {mark ? `Possible watermark at the ${mark.corner}. ` : ""}The original stays in the property library.
          </DialogDescription>
        </div>
        <DialogClose className="du-btn du-btn-circle du-btn-ghost size-11" aria-label="Back to photos"><X size={18} /></DialogClose>
      </div>
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
        <div role="group" aria-label="Preview format" className="flex rounded-xl bg-base-200 p-1">
          {formats.map(option => <button key={option.name} type="button" onClick={() => setFormat(option)} aria-pressed={format === option}
            className={cn("du-btn du-btn-sm h-10 flex-1 gap-1 px-1", format === option ? "du-btn-primary" : "du-btn-ghost")}>
            <option.icon size={16} aria-hidden="true" />{option.name}
          </button>)}
        </div>
        {failed ? <p role="alert">Photo unavailable. Choose another photo.</p> :
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-2 text-xs font-semibold">Original</p>
              <div className="aspect-[4/3] overflow-hidden rounded-lg bg-base-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`Original photo ${number}`} onError={() => setFailed(true)} className="h-full w-full object-contain" />
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold">Proposal preview</p>
              <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-base-200">
                <div className={cn("relative overflow-hidden", format.size)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={`Framed photo ${number}`} className="absolute inset-0 h-full w-full" style={photoFrameStyle(frame)} />
                </div>
              </div>
            </div>
          </div>}
        <fieldset disabled={disabled || failed} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 font-medium">Trim from
              <select className="du-select du-select-sm w-auto" value={frame.edge} onChange={e => setFrame({ ...frame, edge: e.target.value === "top" ? "top" : "bottom" })}>
                <option value="bottom">Bottom</option><option value="top">Top</option>
              </select>
            </label>
            <button type="button" className="du-btn du-btn-ghost du-btn-sm" onClick={() => setFrame(suggestedFrame(src, mark))}>Reset</button>
          </div>
          <label className="block">
            <span className="flex justify-between">Minimum trim <span className="tabular-nums">{frame.trim}%</span></span>
            <input className="h-7 w-full cursor-pointer accent-primary" type="range" aria-label="Minimum trim" min={1} max={35} value={frame.trim} onChange={e => setFrame({ ...frame, trim: e.target.valueAsNumber })} />
          </label>
          <label className="block">
            <span className="flex justify-between">Horizontal focus <span className="tabular-nums">{frame.focus}%</span></span>
            <input className="h-7 w-full cursor-pointer accent-primary" type="range" aria-label="Horizontal focus" min={0} max={100} value={frame.focus} onChange={e => setFrame({ ...frame, focus: e.target.valueAsNumber })} />
          </label>
          {mark && (frame.trim < mark.trim || !mark.corner.startsWith(frame.edge))
            ? <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-950">Check the {mark.corner} corner. This frame may still show the watermark.</p>
            : <p className="text-xs leading-relaxed text-base-content/70">Check focus in the phone view. Framing varies with the screen and PDF layout.</p>}
          {others.length > 0 && <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="du-checkbox du-checkbox-sm mt-0.5" checked={batch} onChange={e => { setBatch(e.target.checked); setConfirmed(false); }} />
            Use the suggested frames for {others.length} other selected {others.length === 1 ? "photo" : "photos"} with a possible watermark.
          </label>}
        </fieldset>
      </div>
      <div className="shrink-0 space-y-3 border-t border-base-300 px-4 py-3 sm:px-6">
        {!failed && <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" disabled={disabled} className="du-checkbox du-checkbox-sm mt-0.5" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          I have permission to crop {batch ? "these photos" : "this photo"} and omit any credit outside the frame.
        </label>}
        <div className="flex flex-wrap justify-end gap-2">
          {current && <button type="button" disabled={disabled} className="du-btn du-btn-sm du-btn-ghost mr-auto min-h-11" onClick={() => onApply([])}>Remove frame</button>}
          <DialogClose className="du-btn du-btn-sm du-btn-ghost min-h-11">Cancel</DialogClose>
          <button type="button" className="du-btn du-btn-sm du-btn-primary min-h-11" disabled={disabled || failed || !confirmed} onClick={() => onApply(batch ? [frame, ...others] : [frame])}>{batch ? `Use ${1 + others.length} frames` : "Use frame"}</button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
