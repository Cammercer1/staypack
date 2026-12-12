import { usePhotoStyle } from "@/components/digital-proposals/PhotoFrames";
import Image from "next/image";
import { ChevronLeft, ChevronRight, ImageIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { ProposalData } from "@/lib/digital-proposals/data";
import styles from "./HavenlyAppraisal.module.css";

type Photo = { src: string; alt: string; property?: boolean };

// Lead with a different view of the property if the agent has chosen one.
export function propertyPhotos({ heroImageUrl, gallery, address }: ProposalData["property"]): Photo[] {
  const photos = [...new Set([...gallery.filter(url => url && url !== heroImageUrl), heroImageUrl].filter(Boolean))];
  return photos.map((src, i) => ({ src, property: true, alt: `${address} · Photo ${i + 1}` }));
}

/** The active comparable can also be selected from the adjacent address list. */
export function PropertyGallery({ label, photos, index, select, children }: {
  label: string; photos: Photo[]; index: number; select: (index: number) => void; children?: ReactNode;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const start = useRef<{ x: number; y: number } | null>(null);
  const current = photos[index];
  const style = usePhotoStyle(current?.property ? current.src : undefined);
  const multiple = photos.length > 1;
  const move = (step: number) => select((index + step + photos.length) % photos.length);
  if (!current) return null;

  return <div className={styles.photography} role="region" aria-label={label} aria-roledescription={multiple ? "carousel" : undefined}
    onKeyDown={event => {
      if (!multiple || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowLeft") move(-1);
      else if (event.key === "ArrowRight") move(1);
      else if (event.key === "Home") select(0);
      else if (event.key === "End") select(photos.length - 1);
      else return;
      event.preventDefault();
    }}
    onTouchStart={event => {
      const touch = event.touches[0];
      start.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    }}
    onTouchEnd={event => {
      if (!start.current || !multiple) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.current.x;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(touch.clientY - start.current.y) * 1.5) move(dx < 0 ? 1 : -1);
      start.current = null;
    }}>
    <div key={index} className={styles.frame}>
      {current.src && !failed.includes(current.src)
        ? <Image unoptimized fill loading="eager" className={styles.photo} style={style} src={current.src} alt={current.alt}
            onError={() => setFailed(previous => [...previous, current.src])} />
        : <span className={styles.missing}><ImageIcon size={25} strokeWidth={1.4} aria-hidden="true" />Photo unavailable</span>}
      {children}
    </div>
    {multiple && <div className={styles.photoControls}>
      <button type="button" aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" size={18} /></button>
      <span aria-live="polite" aria-atomic="true">{index + 1} / {photos.length}<span className="sr-only"> · {current.alt}</span></span>
      <button type="button" aria-label="Next photo" onClick={() => move(1)}><ChevronRight aria-hidden="true" size={18} /></button>
    </div>}
  </div>;
}
