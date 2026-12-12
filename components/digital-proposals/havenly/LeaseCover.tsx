import Image from "next/image";
import { Bath, BedDouble, CarFront } from "lucide-react";
import { resolveTokenText } from "@/lib/digital-proposals/tokens";
import type { ProposalTemplateProps } from "../DigitalProposal";
import styles from "./HavenlyLease.module.css";

export function LeaseCover({ data, draft, fullViewport }: ProposalTemplateProps) {
  const property = data.property;
  const title = resolveTokenText(draft.content.title, data).text.trim();
  const place = [property.suburb, property.state, property.postcode].filter(Boolean).join(" ");
  // Many listings already include the suburb on the street line.
  const comma = title.lastIndexOf(",");
  const suffix = title.slice(comma + 1).trim().toLowerCase();
  const split = comma > 0 && [property.suburb, place].some(value => value && value.toLowerCase() === suffix);
  const street = split ? title.slice(0, comma) : title;
  const features = [
    { Icon: BedDouble, value: property.bedrooms, label: "bedroom" },
    { Icon: Bath, value: property.bathrooms, label: "bathroom" },
    { Icon: CarFront, value: property.carSpaces, label: "car space" },
  ].filter(item => item.value !== null);
  const subtitle = [draft.content.introduction, draft.content.recipientLine]
    .map(line => resolveTokenText(line, data).text).filter(Boolean).join(" ");

  return <section aria-label="Property introduction" className={styles.cover} data-immersive={fullViewport || undefined}>
    {property.heroImageUrl && <Image src={property.heroImageUrl} unoptimized loading="eager" fetchPriority="high"
      data-proposal-critical-image fill sizes="100vw" alt="" className={styles.coverImage} />}
    <div className={styles.coverText}>
      <p className={styles.coverSubtitle}>{subtitle}</p>
      <h1 tabIndex={-1} data-long={street.length > 42 || undefined}>{street}</h1>
      {place && <p className={styles.locality}>{place}</p>}
      {features.length > 0 && <ul aria-label="Property features" className={styles.features}>
        {features.map(({ Icon, value, label }) => <li key={label}>
          <Icon aria-hidden="true" size={20} strokeWidth={1.6} /> {value}
          <span>{label}{value === 1 ? "" : "s"}</span>
        </li>)}
      </ul>}
    </div>
  </section>;
}
