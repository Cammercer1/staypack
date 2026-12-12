import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { saleEstimate, type SalesAppraisal } from "@/lib/digital-proposals/salesPresentation";
import styles from "./HavenlySales.module.css";

const amount = z.string().trim().regex(/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?)?$/)
  .transform(text => Number(text.replaceAll(",", ""))).pipe(z.number().finite().max(Number.MAX_SAFE_INTEGER));
const costs = z.object({
  commission: amount.pipe(z.number().max(100)),
  marketing: amount,
  other: amount,
});
const fields = [
  ["commission", "Agent commission (%)"],
  ["marketing", "Marketing and preparation ($)"],
  ["other", "Legal and other costs ($)"],
] as const;

// Only mounted while the dialog is open. No submission, storage or proposal activity events.
export function SellingCosts({ appraisal, money }: { appraisal: SalesAppraisal; money: (amount: number) => string }) {
  const { register, control, reset } = useForm({ defaultValues: { commission: "", marketing: "", other: "" } });
  const values = useWatch({ control });
  const parsed = costs.safeParse(values);
  const entered = Object.values(values).some(value => value?.trim());
  const result = parsed.data;
  const total = (price: number) => result ? price * result.commission / 100 + result.marketing + result.other : 0;
  const lower = appraisal.minimum && appraisal.maximum && appraisal.minimum <= appraisal.maximum ? appraisal.minimum : appraisal.midpoint;
  const exceeds = lower && total(lower) > lower;
  return <div className={styles.calculator}>
    <p>Try your own figures, including GST. Leave a field blank to exclude it. Ask your agent for a written quote.</p>
    <fieldset>
      <legend className="sr-only">Selling costs including GST</legend>
      {fields.map(([key, label]) => {
        const invalid = parsed.error?.issues.some(issue => issue.path[0] === key);
        return <label key={key}>
          <span>{label}</span>
          <input {...register(key)} autoComplete="off" inputMode="decimal" aria-invalid={invalid} maxLength={15} />
        </label>;
      })}
    </fieldset>
    <div className={styles.result} aria-live="polite" aria-atomic="true">
      <span>Estimated sale price</span>
      <b>{saleEstimate(appraisal, money)}</b>
      {parsed.error ? <span role="alert">Enter positive numbers or zero, with up to two decimal places. Commission cannot exceed 100%.</span>
        : exceeds ? <span role="alert">These costs exceed the low end of the estimate. Check your figures.</span>
        : entered ? <>
          <span>Less estimated costs of {saleEstimate(appraisal, price => money(total(price)))}</span>
          <span>After the costs entered</span>
          <strong>{saleEstimate(appraisal, price => money(price - total(price)))}</strong>
        </> : <span>Enter a cost to see how it changes the estimate.</span>}
    </div>
    <small>Before loan repayments and tax. Your figures stay on this device and clear when you close the calculator.</small>
    <button type="button" onClick={() => reset()} disabled={!entered}>Clear figures</button>
  </div>;
}
