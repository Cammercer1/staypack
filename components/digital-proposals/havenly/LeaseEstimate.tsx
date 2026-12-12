import { useState, type CSSProperties } from "react";
import { ArrowUpRight, Minus, Plus, X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { proposalBrandStyle } from "@/lib/digital-proposals/brandStyle";
import type { ProposalBrand } from "@/lib/digital-proposals/brand";
import { useProposalPageVisible } from "../PreparedProposalPage";
import { formatEvidenceDate } from "@/lib/appraisals/formatEvidenceDate";
import type { AppraisalProposalData } from "@/lib/digital-proposals/appraisalData";
import type { ProposalData } from "@/lib/digital-proposals/data";
import { weeklyToMonthly, rentForPeriod } from "@/lib/property-market";
import { formatCurrency } from "@/lib/reports/formatters";
import { LeasePhotography } from "./LeasePhotography";
import styles from "./HavenlyLease.module.css";

type Lease = Extract<AppraisalProposalData, { kind: "lease" }>;
const periods = { week: "Weekly", month: "Monthly", year: "Annual" };
type Period = keyof typeof periods;

function RentGuide({ data, appraisal }: { data: ProposalData; appraisal: Lease }) {
  const [period, setPeriod] = useState<Period>(data.market?.rentPeriod ?? "week");
  const [vacant, setVacant] = useState(0);
  const { minimum, maximum, midpoint } = appraisal;
  function range(convert: (weekly: number) => number) {
    const amount = (weekly: number) => formatCurrency(convert(weekly), data.market?.currency);
    if (minimum === null || maximum === null || minimum > maximum) return midpoint === null ? null : amount(midpoint);
    const low = amount(minimum), high = amount(maximum);
    return low === high ? low : `${low} – ${high}`;
  }
  const paid = 52 - vacant;
  const estimate = range(weekly => period === "year" ? weekly * paid : period === "month" ? weeklyToMonthly(weekly) : weekly);

  if (!estimate) return <p className={styles.copy}>Contact {data.agency.name} to discuss the rent for this property.</p>;
  return <>
    <div className={styles.switcher} role="group" aria-label="Show estimated rent" data-period={period}>
      {(Object.keys(periods) as Period[]).map(key => <button key={key} type="button" aria-pressed={period === key}
        onClick={() => setPeriod(key)}>{periods[key]}</button>)}
    </div>
    <div className={styles.figures} aria-live="polite" aria-atomic="true">
      <p className={styles.value} key={period}>{estimate}</p>
      <p className={styles.unit}>Estimated rent per {period} <span>·</span> before fees and costs</p>
    </div>
    {period === "year" ? <div className={styles.scenario}>
      <div className={styles.stepper}>
        <span>Time between tenants</span>
        <button type="button" aria-label="One fewer week vacant" disabled={!vacant} onClick={() => setVacant(v => v - 1)}><Minus size={16} /></button>
        <strong>{vacant} {vacant === 1 ? "week" : "weeks"}</strong>
        <button type="button" aria-label="One more week vacant" disabled={!paid} onClick={() => setVacant(v => v + 1)}><Plus size={16} /></button>
      </div>
      <input className={styles.slider} type="range" min={0} max={52} value={vacant} aria-label="Weeks vacant"
        style={{ "--vacant": `${vacant / 52 * 100}%` } as CSSProperties}
        onChange={event => setVacant(event.currentTarget.valueAsNumber)} />
      <p>{vacant === 0 ? "Assumes 52 weeks of rent. Adjust the slider to explore a gap between tenancies."
        : `Based on ${paid} ${paid === 1 ? "week" : "weeks"} of rent, an estimated ${range(weekly => weekly * vacant)} less than a full year.`}</p>
    </div> : <p className={styles.explanation}>
      {period === "month" && "Monthly figures average 52 weeks of rent over 12 months. "}
      The final rent will depend on the home’s condition, what’s included and demand when you list.
    </p>}
  </>;
}

function SuburbMarket({ data, market }: { data: ProposalData; market: NonNullable<Lease["market"]> }) {
  const { medianWeeklyRent, renterPercent, vacancyRate, asOf } = market;
  if (medianWeeklyRent === null && renterPercent === null && vacancyRate === null) return null;
  const suburb = market.suburb.toLowerCase() === data.property.suburb.toLowerCase() ? data.property.suburb : market.suburb;
  const period = data.market?.rentPeriod ?? "week";
  return <section className={styles.market} aria-label="Local rental market">
    <div>
      <p className={styles.eyebrow}>Local rental market</p>
      <h2>{suburb || "Suburb snapshot"}</h2>
      {asOf && <p>As at {formatEvidenceDate(asOf)}</p>}
    </div>
    <dl>
      {medianWeeklyRent !== null && <div><dt>Median {market.segment ? `${market.segment} ` : ""}rent per {period}</dt>
        <dd>{formatCurrency(rentForPeriod(medianWeeklyRent, data.market), data.market?.currency)}</dd></div>}
      {vacancyRate !== null && <div><dt>Vacancy rate</dt><dd>{vacancyRate}%</dd></div>}
      {renterPercent !== null && <div><dt>Renter households</dt><dd>{renterPercent}%</dd></div>}
    </dl>
  </section>;
}

function Assessment({ appraisal, address, brand }: { appraisal: Lease; address: string; brand: ProposalBrand }) {
  const visible = useProposalPageVisible();
  const { summary, highlights, methodology } = appraisal;
  if (!summary.trim() && !highlights.length && !methodology.trim()) return null;
  return <Dialog key={visible ? "visible" : "hidden"}>
    <DialogTrigger className={styles.readMore}>How we arrived at the estimate <ArrowUpRight size={17} aria-hidden="true" /></DialogTrigger>
    <DialogContent showCloseButton={false} style={proposalBrandStyle(brand)}
      className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-none bg-(--proposal-bg) p-0 font-[family-name:var(--proposal-body)] text-(--proposal-text) sm:max-w-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-current/15 px-6 py-5 sm:px-8">
        <div>
          <DialogTitle className="text-2xl font-medium tracking-tight sm:text-3xl">Our assessment</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-(--proposal-muted) [overflow-wrap:anywhere]">{address}</DialogDescription>
        </div>
        <DialogClose aria-label="Close assessment" className="-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center hover:bg-(--proposal-surface)">
          <X size={20} aria-hidden="true" />
        </DialogClose>
      </div>
      <div role="region" aria-label="Assessment details" tabIndex={0} className={styles.notes}>
        {summary && <p>{summary}</p>}
        {highlights.length > 0 && <ul>{highlights.map((point, i) => <li key={i}>{point}</li>)}</ul>}
        {methodology && <p className="text-sm text-(--proposal-muted)">{methodology}</p>}
      </div>
    </DialogContent>
  </Dialog>;
}

export function LeaseEstimate({ data, appraisal, title, brand }: { data: ProposalData; appraisal: Lease; title: string; brand: ProposalBrand }) {
  const [index, setIndex] = useState(0);
  const { heroImageUrl, gallery, address } = data.property;
  // Lead with a different view of the property if the agent has chosen one.
  const photos = [...new Set([...gallery.filter(url => url && url !== heroImageUrl), heroImageUrl].filter(Boolean))];
  return <section>
    <div className={styles.estimate}>
      <div className={styles.rent}>
        <h1 className={styles.title} tabIndex={-1}>{title}</h1>
        <RentGuide data={data} appraisal={appraisal} />
        <Assessment appraisal={appraisal} address={address} brand={brand} />
      </div>
      {photos.length > 0 && <LeasePhotography label="Property photos" index={index} select={setIndex}
        photos={photos.map((src, i) => ({ src, alt: `${address} · Photo ${i + 1}` }))} />}
    </div>
    {appraisal.market && <SuburbMarket data={data} market={appraisal.market} />}
  </section>;
}
