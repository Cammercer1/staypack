import { SuburbSnapshot } from "@/components/appraisals/SuburbSnapshot";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { formatEvidenceDate } from "@/lib/appraisals/formatEvidenceDate";
import type { ProposalBrand } from "@/lib/digital-proposals/brand";
import type { ProposalData } from "@/lib/digital-proposals/data";
import { saleEstimate, salePosition, selectedSales, type SalesAppraisal } from "@/lib/digital-proposals/salesPresentation";
import { formatCurrency } from "@/lib/reports/formatters";
import { AppraisalDialog, Assessment } from "./Assessment";
import { PropertyGallery, propertyPhotos } from "./PropertyGallery";
import shared from "./HavenlyAppraisal.module.css";
import styles from "./HavenlySales.module.css";

const SellingCosts = dynamic(() => import("./SellingCosts").then(m => m.SellingCosts), {
  loading: () => <p role="status">Loading calculator…</p>,
});

function SaleComparison({ appraisal, money }: { appraisal: SalesAppraisal; money: (amount: number) => string }) {
  const chart = selectedSales(appraisal);
  const [index, setIndex] = useState<number | null>(null);
  if (!chart) return null;
  const { sales, low, high, start, end, position, nearest } = chart;
  // Start at the sale nearest the centre of the range, keeping every result on the scale.
  const active = index === null ? nearest : sales[index] ?? nearest;
  const move = (step: number) => setIndex((sales.indexOf(active) + step + sales.length) % sales.length);
  // Equal sale prices share a position. Tapping their marker cycles through the homes.
  const prices = [...new Set(sales.map(sale => sale.price))];
  const label = (sale: typeof active) => `${sale.name} · Sold${sale.soldDate ? " " + formatEvidenceDate(sale.soldDate) : ""}`;

  return <section aria-label="Selected sales and your estimate" className={styles.chart}>
    <div className={styles.scale}>
      <div className={styles.legend}>
        <h2>{sales.length} selected sale{sales.length === 1 ? "" : "s"}</h2>
        <span>Estimated range</span>
      </div>
      <div className={styles.track}>
        <span className={styles.band} style={{ left: start, right: `calc(100% - ${end})` }} />
        {prices.map(price => {
          const matches = sales.filter(sale => sale.price === price);
          const next = matches[(matches.indexOf(active) + 1) % matches.length];
          const name = matches.length > 1 ? `${matches.length} sales at ${money(price)}. Show ${next.name}` : `${label(next)} for ${money(price)}`;
          return <button type="button" key={price} style={{ left: position(price) }} aria-label={name}
            aria-pressed={price === active.price} onClick={() => setIndex(sales.indexOf(next))}>
            {matches.length > 1 && <span aria-hidden="true">×{matches.length}</span>}
          </button>;
        })}
        <span className={styles.marker} style={{ left: position(active.price) }} />
      </div>
      <div className={styles.ends}><span>{money(low)}</span><span>{money(high)}</span></div>
    </div>
    <div className={styles.selected}>
      <div aria-live="polite" aria-atomic="true">
        <div key={active.id}>
          <p>{label(active)}</p>
          <strong>{money(active.price)}</strong>
          <p>{salePosition(active.price, appraisal, money)}</p>
        </div>
      </div>
      {sales.length > 1 && <div className={styles.arrows}>
        <button type="button" aria-label="Previous sale" onClick={() => move(-1)}><ArrowLeft aria-hidden="true" size={18} /></button>
        <button type="button" aria-label="Next sale" onClick={() => move(1)}><ArrowRight aria-hidden="true" size={18} /></button>
      </div>}
    </div>
  </section>;
}

export function SalesEstimate({ data, appraisal, title, brand, showEvidence, motion }: {
  data: ProposalData; appraisal: SalesAppraisal; title: string; brand: ProposalBrand; showEvidence: boolean; motion: boolean;
}) {
  const [index, setIndex] = useState(0);
  const photos = propertyPhotos(data.property);
  const money = (price: number) => formatCurrency(price, data.market?.currency);
  const estimate = saleEstimate(appraisal, money);
  return <section className={motion ? styles.motion : undefined}>
    <div className={`${shared.estimate} ${styles.estimate}`}>
      <div className={styles.summary}>
        <h1 tabIndex={-1} className={shared.title}>{title}</h1>
        {estimate ? <>
          <p className={styles.amount} data-long={estimate.length > 23 || undefined}>{estimate}</p>
          <p className={styles.caveat}>Before selling costs. The final price will depend on presentation, buyer interest and negotiations.</p>
        </> : <p className={shared.intro}>Contact {data.agency.name} to discuss a price estimate for your home.</p>}
        {appraisal.summary && <p className={styles.assessment}>{appraisal.summary}</p>}
        <div className={styles.actions}>
          <Assessment appraisal={appraisal} address={data.property.address} brand={brand} />
          {estimate && <AppraisalDialog action="Explore selling costs" label="Calculator" heading="After selling costs" address={data.property.address} brand={brand}>
            <SellingCosts appraisal={appraisal} money={money} />
          </AppraisalDialog>}
        </div>
      </div>
      {photos.length > 0 && <PropertyGallery label="Property photos" index={index} select={setIndex} photos={photos} />}
      {showEvidence && <SaleComparison appraisal={appraisal} money={money} />}
    </div>
    <SuburbSnapshot view="proposal" kind="sales" insights={appraisal.suburbInsights} />
  </section>;
}
