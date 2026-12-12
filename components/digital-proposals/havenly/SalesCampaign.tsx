import { usePhotoStyle } from "@/components/digital-proposals/PhotoFrames";
import Image from "next/image";
import { useState } from "react";
import type { ProposalData } from "@/lib/digital-proposals/data";
import type { ProposalPage } from "@/lib/digital-proposals/template";
import { resolveTokenText } from "@/lib/digital-proposals/tokens";
import { propertyPhotos } from "./PropertyGallery";
import shared from "./HavenlyAppraisal.module.css";
import styles from "./HavenlySales.module.css";

export function SalesCampaign({ data, page, methods, motion }: {
  data: ProposalData; page: ProposalPage; methods: NonNullable<ProposalPage["sellingMethods"]>; motion: boolean;
}) {
  const [index, setIndex] = useState(0);
  const method = methods[index];
  const text = (value: string) => resolveTokenText(value, data).text;
  const photos = propertyPhotos(data.property);
  const photo = photos[index + 1] ?? photos[index] ?? photos[0];
  const style = usePhotoStyle(photo?.src);
  const points = [
    ["How it works", method.process],
    ["What you decide", method.decision],
    ["What to weigh up", method.tradeoff],
  ];

  return <div className={motion ? styles.motion : undefined}>
    <h1 className={shared.title} tabIndex={-1}>{text(page.title)}</h1>
    <p className={shared.intro}>{text(page.body)}</p>
    <div className={styles.campaign}>
      <div className={styles.scene}>
        {photo && <Image key={photo.src} style={style} src={photo.src} alt="" fill unoptimized loading="eager" />}
        <div key={index}>
          <span>{text(method.name)}</span>
          <h2>{text(method.headline)}</h2>
        </div>
      </div>
      <div className={styles.methods}>
        <div className={styles.toggle} role="group" aria-label="Selling method" data-second={index === 1 || undefined}>
          {methods.map((option, i) => <button key={i} type="button" aria-pressed={index === i} onClick={() => setIndex(i)}>
            {text(option.name)}
          </button>)}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <dl key={index}>
            {points.map(([label, copy]) => <div key={label}><dt>{label}</dt><dd>{text(copy)}</dd></div>)}
          </dl>
        </div>
      </div>
    </div>
  </div>;
}
