import { useState } from "react";
import { Bath, BedDouble, CarFront, ChevronRight } from "lucide-react";
import type { ProposalBrand } from "@/lib/digital-proposals/brand";
import type { ProposalData } from "@/lib/digital-proposals/data";
import { comparablePrice, salePosition, selectedSales, type SalesAppraisal } from "@/lib/digital-proposals/salesPresentation";
import { formatEvidenceDate } from "@/lib/appraisals/formatEvidenceDate";
import { formatCurrency } from "@/lib/reports/formatters";
import { AppraisalDialog } from "./Assessment";
import { PropertyGallery } from "./PropertyGallery";
import shared from "./HavenlyAppraisal.module.css";
import styles from "./HavenlySales.module.css";

type Comparable = SalesAppraisal["comparables"][number];

function PropertyFacts({ item }: { item: Comparable }) {
  const features = [
    { Icon: BedDouble, value: item.bedrooms, label: "bedroom" },
    { Icon: Bath, value: item.bathrooms, label: "bathroom" },
    { Icon: CarFront, value: item.carSpaces, label: "car space" },
  ];
  return <span className={styles.facts}>
    {features.map(({ Icon, value, label }) => value != null && <span key={label}>
      <Icon aria-hidden="true" size={16} />{value}<span className="sr-only"> {label}{value === 1 ? "" : "s"}</span>
    </span>)}
    {item.area && <span>{item.area.value.toLocaleString("en-AU")} m² {item.area.kind}</span>}
  </span>;
}

function statusLabel(item: Comparable) {
  if (item.status === "for_sale") return "For sale";
  return item.soldDate ? `Sold ${formatEvidenceDate(item.soldDate)}` : "Sold";
}

export function SalesEvidence({ data, brand, appraisal, showRange, motion }: {
  data: ProposalData; brand: ProposalBrand; appraisal: SalesAppraisal; showRange: boolean; motion: boolean;
}) {
  const { comparables, evidenceNote } = appraisal;
  const sold = comparables.filter(item => item.status === "sold");
  const listed = comparables.filter(item => item.status === "for_sale");
  const [group, setGroup] = useState<"sold" | "listed">(sold.length ? "sold" : "listed");
  const [index, setIndex] = useState(0);
  const showListed = !sold.length || (group === "listed" && listed.length > 0);
  const items = showListed ? listed : sold;
  const selected = items[index] ?? items[0];
  if (!selected) return <p className={shared.copy}>{evidenceNote || "No comparable properties are included in this appraisal."}</p>;

  const money = (price: number) => formatCurrency(price, data.market?.currency);
  const guide = showRange && !showListed && selected.price ? salePosition(selected.price, appraisal, money) : null;
  const comparison = showRange && !showListed ? selectedSales(appraisal) : null;
  const suburb = selected.suburb && !selected.name.toLowerCase().includes(selected.suburb.toLowerCase()) ? selected.suburb : null;
  return <div className={motion ? styles.motion : undefined}>
    <div className={styles.evidenceIntro}>
      {sold.length > 0 && listed.length > 0 && <div className={styles.toggle} role="group" aria-label="Compare properties" data-second={showListed || undefined}>
        <button type="button" aria-pressed={!showListed} onClick={() => { setGroup("sold"); setIndex(0); }}>Sold ({sold.length})</button>
        <button type="button" aria-pressed={showListed} onClick={() => { setGroup("listed"); setIndex(0); }}>For sale ({listed.length})</button>
      </div>}
      <p>{showListed ? "Listed at the time of this appraisal. Asking prices may differ from the final sale price."
        : comparison && comparison.sales.length > 1
          ? `${comparison.within} of the ${comparison.sales.length} disclosed sale prices shown here fell within your estimated range.`
          : "Compare the results below. Differences in size, condition and outlook can affect what a buyer will pay."}</p>
      {evidenceNote && <AppraisalDialog action="How these properties compare" label="Comparison" heading="Our comparison" address={data.property.address} brand={brand}>
        <p>{evidenceNote}</p>
        {appraisal.evidenceDisclaimer && <p className="text-sm text-(--proposal-muted)">{appraisal.evidenceDisclaimer}</p>}
      </AppraisalDialog>}
    </div>
    <div className={shared.evidence}>
      <PropertyGallery key={group} label="Comparable properties" photos={items.map(item => ({ src: item.imageUrl, alt: item.name }))}
        index={items.indexOf(selected)} select={setIndex}>
        <div className={`${shared.caption} ${styles.caption}`} data-proposal-comparable={comparables.indexOf(selected)}>
          <span>{selected.name}{suburb && `, ${suburb}`}</span>
          <p data-long={comparablePrice(selected, money).length > 15 || undefined}>{comparablePrice(selected, money)}</p>
          <span>{statusLabel(selected)}{guide && ` · ${guide}`}</span>
        </div>
      </PropertyGallery>
      <div className={`${shared.rows} ${styles.rows}`} role="group" aria-label={showListed ? "Choose a listing" : "Choose a sale"}>
        {items.map((item, i) => <button key={item.id} type="button" aria-pressed={item === selected} onClick={() => setIndex(i)}>
          <span className={shared.ordinal} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
          <span className={shared.description}>
            <strong>{item.name}</strong>
            <PropertyFacts item={item} />
          </span>
          <span className={`${shared.price} ${styles.price}`} data-long={comparablePrice(item, money).length > 14 || undefined}>
            {comparablePrice(item, money)}<small>{statusLabel(item)}</small>
          </span>
          <ChevronRight aria-hidden="true" size={16} />
        </button>)}
      </div>
    </div>
  </div>;
}
