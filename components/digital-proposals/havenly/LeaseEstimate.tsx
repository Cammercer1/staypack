import { SuburbSnapshot } from "@/components/appraisals/SuburbSnapshot";
import { useState, type CSSProperties } from "react";
import { Minus, Plus } from "lucide-react";
import type { ProposalBrand } from "@/lib/digital-proposals/brand";
import { formatEvidenceDate } from "@/lib/appraisals/formatEvidenceDate";
import type { AppraisalProposalData } from "@/lib/digital-proposals/appraisalData";
import type { ProposalData } from "@/lib/digital-proposals/data";
import { weeklyToMonthly, rentForPeriod } from "@/lib/property-market";
import { formatCurrency } from "@/lib/reports/formatters";
import { Assessment } from "./Assessment";
import { PropertyGallery, propertyPhotos } from "./PropertyGallery";
import styles from "./HavenlyAppraisal.module.css";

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

export function LeaseEstimate({ data, appraisal, title, brand }: { data: ProposalData; appraisal: Lease; title: string; brand: ProposalBrand }) {
  const [index, setIndex] = useState(0);
  const photos = propertyPhotos(data.property);
  return <section>
    <div className={styles.estimate}>
      <div className={styles.rent}>
        <h1 className={styles.title} tabIndex={-1}>{title}</h1>
        <RentGuide data={data} appraisal={appraisal} />
        <Assessment appraisal={appraisal} address={data.property.address} brand={brand} />
      </div>
      {photos.length > 0 && <PropertyGallery label="Property photos" index={index} select={setIndex}
        photos={photos} />}
    </div>
    <SuburbSnapshot view="proposal" kind="lease" insights={appraisal.suburbInsights} />
    {!appraisal.suburbInsights && appraisal.market && <SuburbMarket data={data} market={appraisal.market} />}
  </section>;
}
