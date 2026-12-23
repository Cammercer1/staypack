import { suburbDisplay, type SuburbInsights } from "@/lib/appraisals/suburbInsights";

type Props = {
  insights?: SuburbInsights;
  kind: "lease" | "sales";
  view: "editor" | "proposal" | "print";
};

export function SuburbSnapshot({ insights, kind, view }: Props) {
  if (!insights) return null;
  const { metrics, title, source } = suburbDisplay(insights, kind);
  if (!metrics.length) return null;

  // Keep a single compact row on the fixed-height second page, including six-comparable reports.
  if (view === "print") return (
    <section aria-label={title} className="flex shrink-0 items-center gap-3 border-t border-current/20 py-2 text-[10px] leading-tight">
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold break-words">{title}</h3>
        <p className="mt-0.5 text-[9px]">{source}</p>
      </div>
      <dl className="flex shrink-0 gap-4">
        {metrics.map(metric => <div key={metric.label}>
          <dt>{metric.label}</dt>
          <dd className="mt-0.5 text-[13px] font-semibold">{metric.value}</dd>
        </div>)}
      </dl>
    </section>
  );

  const proposal = view === "proposal";
  return (
    <section aria-label={title} className={proposal
      ? "mt-7 border-t border-current/15 pt-6"
      : "rounded-xl border border-base-300 bg-base-200/30 p-4 text-sm"}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className={proposal ? "font-[family-name:var(--proposal-heading)] text-2xl" : "font-semibold"}>{title}</h3>
        <p className="text-xs opacity-75">{source}</p>
      </div>
      <dl className={proposal ? "mt-4 flex flex-wrap gap-5" : "mt-2 divide-y divide-base-300"}>
        {metrics.map(metric => <div key={metric.label} className={proposal
          ? "flex min-w-40 flex-1 flex-col-reverse gap-1"
          : "flex flex-wrap items-baseline justify-between gap-x-3 py-1.5"}>
          <dt className="opacity-80">{metric.label}</dt>
          <dd className={proposal ? "text-2xl font-medium tabular-nums" : "font-semibold tabular-nums"}>{metric.value}</dd>
        </div>)}
      </dl>
    </section>
  );
}
