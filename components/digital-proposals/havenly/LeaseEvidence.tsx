import { useState } from "react";
import { Bath, BedDouble, CarFront, ChevronDown, ChevronRight } from "lucide-react";
import type { AppraisalProposalData } from "@/lib/digital-proposals/appraisalData";
import type { ProposalData } from "@/lib/digital-proposals/data";
import { rentForPeriod } from "@/lib/property-market";
import { formatCurrency } from "@/lib/reports/formatters";
import { LeasePhotography } from "./LeasePhotography";
import styles from "./HavenlyLease.module.css";

type Lease = Extract<AppraisalProposalData, { kind: "lease" }>;

export function LeaseEvidence({ data, appraisal, showRange }: {
  data: ProposalData; appraisal: Lease; showRange: boolean;
}) {
  const [index, setIndex] = useState(0);
  const { comparables, evidenceNote, minimum, maximum } = appraisal;
  const selected = comparables[index];
  const rent = (weekly: number) => formatCurrency(rentForPeriod(weekly, data.market), data.market?.currency);
  const period = data.market?.rentPeriod ?? "week";
  const price = selected?.price;
  const guide = showRange && price != null && minimum !== null && maximum !== null && minimum <= maximum
    ? minimum === maximum
      ? `Your estimate is ${rent(minimum)} per ${period}`
      : `${price < minimum ? "Below" : price > maximum ? "Above" : "Within"} your ${rent(minimum)} – ${rent(maximum)} estimate`
    : null;

  return <div>
    {selected ? <>
      <p className={styles.intro}>Select a home to compare its asking rent. The final rent agreed with a tenant may differ.</p>
      <div className={styles.evidence}>
        <LeasePhotography label="Comparable properties" photos={comparables.map(item => ({ src: item.imageUrl, alt: item.name }))}
          index={index} select={setIndex}>
          <div className={styles.caption} data-proposal-comparable={index}>
            <span>{selected.name}</span>
            <p>{price !== null ? <>{rent(price)} <small>per {period}</small></> : "Price not disclosed"}</p>
            {guide && <span>{guide}</span>}
          </div>
        </LeasePhotography>
        <div className={styles.rows} role="group" aria-label="Choose a comparable rental">
          {comparables.map((item, i) => <button key={item.id} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>
            <span className={styles.ordinal} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <span className={styles.description}>
              <strong>{item.name}</strong>
              <span>
                {item.bedrooms !== null && <><BedDouble aria-hidden="true" size={16} />{item.bedrooms}<span className="sr-only"> bedroom{item.bedrooms === 1 ? "" : "s"}</span></>}
                {item.bathrooms !== null && <><Bath aria-hidden="true" size={16} />{item.bathrooms}<span className="sr-only"> bathroom{item.bathrooms === 1 ? "" : "s"}</span></>}
                {item.carSpaces != null && <><CarFront aria-hidden="true" size={16} />{item.carSpaces}<span className="sr-only"> car space{item.carSpaces === 1 ? "" : "s"}</span></>}
              </span>
            </span>
            <span className={styles.price}>{item.price !== null ? <>{rent(item.price)}<small>per {period}</small></> : "Undisclosed"}</span>
            <ChevronRight aria-hidden="true" size={16} />
          </button>)}
        </div>
      </div>
      {evidenceNote && <details className={styles.details}>
        <summary>What these listings tell us <ChevronDown size={17} aria-hidden="true" /></summary>
        <p className="max-w-4xl">{evidenceNote}</p>
      </details>}
    </> : <p className={styles.copy}>{evidenceNote || "No comparable rentals are included in this appraisal."}</p>}
  </div>;
}
