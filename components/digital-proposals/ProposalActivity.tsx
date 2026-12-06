"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, AlertCircle, Clock3, Eye, Info, Loader2, RefreshCw } from "lucide-react";
import { useAppraisalRoutes } from "@/components/appraisals/AppraisalRoutes";
import { describeVisitEvent, type ActivityPeriod, type VisitActivity, type VisitTarget } from "@/lib/digital-proposals/visitActivity";
import { ActivityBreakdown, activityDate, activityDateTime, ProposalVisitHistory, SingleVisitActivity } from "./ProposalVisitHistory";
import { proposalFetch } from "./proposalFetch";

type Query = { period: ActivityPeriod; version: string; page: number; through?: string; target?: VisitTarget };
const initialQuery: Query = { period: "all", version: "", page: 1 };
type Result = { key: string; query: Query; data?: VisitActivity; error?: string };

function ActivityWorkspace({ api, refreshKey, hasLiveLink, onShare }: { api: string; refreshKey?: string; hasLiveLink: boolean; onShare?: () => void }) {
  const [query, setQuery] = useState(initialQuery);
  const [mobileView, setMobileView] = useState<"visits" | "breakdown">("visits");
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [versions, setVersions] = useState<VisitActivity["versions"]>([]);
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const focusHistory = useRef(false);
  const search = new URLSearchParams({ view: "visits", period: query.period, page: String(query.page) });
  if (query.version) search.set("version", query.version);
  if (query.through) search.set("through", query.through);
  if (query.target) {
    search.set("target", query.target.target);
    search.set("kind", query.target.kind);
    search.set("targetVersion", query.target.versionId);
  }
  const url = `${api}/proposal/activity?${search}`;
  const key = `${url}:${refreshKey ?? ""}:${reload}`;
  useEffect(() => {
    const controller = new AbortController();
    void proposalFetch<VisitActivity>(url, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setResult({ key, query, data });
      setVersions(data.versions);
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, query, error: error instanceof Error ? error.message : "Unable to load proposal activity." });
    });
    return () => controller.abort();
  }, [key, query, url]);
  const loading = result?.key !== key;
  const sameScope = result?.query.period === query.period && result.query.version === query.version;
  const data = sameScope ? result?.data : undefined;
  useEffect(() => {
    if (loading || !data || !focusHistory.current) return;
    focusHistory.current = false;
    historyHeading.current?.focus();
  }, [data, loading]);
  function selectTarget(target?: VisitTarget) {
    focusHistory.current = true;
    setMobileView("visits");
    setQuery(current => ({ ...current, target, page: 1, through: data?.through }));
  }
  const firstVisit = data?.visits[0];
  const singleVisit = data?.visitCount === 1 && !result?.query.target && firstVisit && firstVisit.eventCount > 0
    && firstVisit.eventCount === firstVisit.events.length ? firstVisit : undefined;
  const error = !loading && result?.error;
  const filtered = Boolean(query.version || query.period !== "all");
  function refresh() {
    focusHistory.current = false;
    setQuery(current => ({ ...current, page: 1, through: undefined }));
    setReload(value => value + 1);
  }
  return <section aria-label="Proposal activity" className="@container/activity min-w-0 rounded-2xl border border-base-300 bg-base-100 p-4 text-base-content sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div><h2 className="text-2xl font-semibold tracking-tight">Proposal activity</h2>
        <p className="mt-1 text-sm text-base-content/75">Anonymous visits to the shared proposal, including forwarded links.</p></div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        {versions.length > 1 && <select aria-label="Published version" className="du-select du-select-sm min-h-11 w-auto max-w-full" value={query.version}
          onChange={event => setQuery({ ...initialQuery, period: query.period, version: event.target.value })}>
          <option value="">All versions</option>
          {versions.map(version => <option key={version.id} value={version.id}>Version {version.number} · {activityDate(version.createdAt)}</option>)}
        </select>}
        <select aria-label="Activity period" className="du-select du-select-sm min-h-11 w-auto" value={query.period}
          onChange={event => setQuery({ ...initialQuery, version: query.version, period: event.target.value as ActivityPeriod })}>
          <option value="all">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        </select>
        <button type="button" disabled={loading} aria-label="Refresh activity" title="Refresh activity" onClick={refresh} className="du-btn du-btn-sm du-btn-square du-btn-ghost min-h-11 min-w-11">
          {loading ? <Loader2 size={17} aria-hidden="true" className="motion-safe:animate-spin" /> : <RefreshCw size={17} aria-hidden="true" />}
        </button>
      </div>
    </header>
    <div role="status" className="sr-only">{loading ? "Loading proposal activity" : data ? `${data.matchingVisits} matching visits. History page ${query.page}.` : ""}</div>
    {error && <div role="alert" className="du-alert du-alert-error du-alert-soft mt-4 flex flex-wrap items-center gap-2">
      <AlertCircle size={18} aria-hidden="true" /><span className="min-w-0 flex-1">{error}</span>
      <button type="button" onClick={() => setReload(value => value + 1)} className="du-btn du-btn-sm min-h-11">Try again</button>
    </div>}
    {loading && !data && <div aria-hidden="true" className="mt-5 space-y-5">
      <div className="du-skeleton h-32 w-full motion-reduce:animate-none" />
      <div className="du-skeleton h-6 w-32 motion-reduce:animate-none" />
      <div className="du-skeleton h-14 w-full motion-reduce:animate-none" />
    </div>}
    {data && singleVisit && <SingleVisitActivity activity={data} visit={singleVisit} />}
    {data && result && !singleVisit && (data.visitCount > 0 && data.latest ? <>
      <div className="mt-4 grid items-center gap-5 rounded-2xl border border-base-300 bg-base-200/55 px-4 py-5 @min-[700px]/activity:grid-cols-[1.15fr_1fr] @min-[700px]/activity:px-6">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-medium text-primary"><Activity size={16} aria-hidden="true" />Latest activity</h3>
          <p className="mt-2 text-xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere]">{describeVisitEvent(data.latest)}</p>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-base-content/75">
            <Clock3 size={13} aria-hidden="true" /><time dateTime={data.latest.at}>{activityDateTime(data.latest.at)}</time>
            {data.versions.length > 1 && <span>· Version {data.versions.find(item => item.id === data.latest?.versionId)?.number}</span>}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-3 border-t border-base-300 pt-4 @min-[700px]/activity:border-t-0 @min-[700px]/activity:border-l @min-[700px]/activity:pt-0 @min-[700px]/activity:pl-6">
          {([["Visits", data.visitCount], ["File clicks", data.fileClicks], ["Agreement clicks", data.agreementClicks]] as const).map(([label, value]) => <div key={label} className="flex min-w-0 flex-col-reverse justify-end gap-1">
            <dt className="text-xs font-medium text-base-content/75">{label}</dt><dd className="text-3xl font-semibold tabular-nums">{value.toLocaleString("en-AU")}</dd>
          </div>)}
        </dl>
      </div>
      <div role="group" aria-label="Activity view" className="mt-5 flex gap-1 rounded-xl bg-base-200 p-1 @min-[700px]/activity:hidden">
        {([["visits", "Visit history"], ["breakdown", "Pages & clicks"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={mobileView === value}
          className="du-btn du-btn-sm du-btn-ghost min-h-11 flex-1 aria-pressed:bg-base-100 aria-pressed:text-primary" onClick={() => setMobileView(value)}>{label}</button>)}
      </div>
      <div className="mt-5 grid gap-7 @min-[700px]/activity:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className={mobileView === "visits" ? "min-w-0" : "hidden min-w-0 @min-[700px]/activity:block"}><ProposalVisitHistory activity={data} page={result.query.page} target={result.query.target} heading={historyHeading}
          loading={loading} onClear={() => selectTarget()} onPage={page => {
            focusHistory.current = true;
            setQuery(current => ({ ...current, page, through: data.through }));
          }} /></div>
        <div className={mobileView === "breakdown" ? "min-w-0 @min-[700px]/activity:border-l @min-[700px]/activity:border-base-300 @min-[700px]/activity:pl-6" : "hidden min-w-0 @min-[700px]/activity:block @min-[700px]/activity:border-l @min-[700px]/activity:border-base-300 @min-[700px]/activity:pl-6"}><ActivityBreakdown key={query.version + query.period} activity={data} selected={result.query.target} onSelect={selectTarget} /></div>
      </div>
    </> : <div className="mt-5 rounded-xl border border-dashed border-base-300 px-5 py-7">
      <Eye size={22} aria-hidden="true" className="mb-3 text-base-content/70" />
      <h3 className="text-lg font-semibold">{filtered ? "No visits in this selection" : hasLiveLink ? "Waiting for the first visit" : versions.length ? "No recorded visits" : "Share your proposal to see visits"}</h3>
      <p className="mt-2 max-w-xl text-sm text-base-content/75">{filtered ? "Check activity across all dates and versions." : hasLiveLink ? "Activity will appear here when someone uses the shared proposal link." : versions.length ? "There is no active share link. You can review the sharing options for this proposal." : "Publish the proposal and send its link. Page views and clicks will appear here."}</p>
      {filtered ? <button type="button" className="du-btn du-btn-sm mt-3 min-h-11" onClick={() => setQuery(initialQuery)}>Clear filters</button>
        : onShare && <button type="button" className="du-btn du-btn-sm mt-3 min-h-11" onClick={onShare}>Go to sharing</button>}
    </div>)}
    {data && <footer className="mt-4 border-t border-base-300 pt-1 text-xs leading-relaxed text-base-content/75">
      <details className="mt-1"><summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-primary"><Info size={14} aria-hidden="true" />How activity is counted</summary>
        <p className="max-w-2xl pb-2">A visit uses a browser tab on a shared link and expires after 30 minutes of inactivity. Each page or action counts once per visit and published version. File and agreement clicks record the click only. Confirm completed signatures with your signing service.</p>
        <p className="pb-2">{data.openCount} recorded proposal {data.openCount === 1 ? "open" : "opens"} in this selection. All times are shown in Sydney time.</p>
      </details>
    </footer>}
  </section>;
}

export function ProposalActivity({ reportId, refreshKey, hasLiveLink, onShare }: { reportId: string; refreshKey?: string; hasLiveLink: boolean; onShare?: () => void }) {
  const { api } = useAppraisalRoutes(reportId);
  return <ActivityWorkspace key={api} api={api} refreshKey={refreshKey} hasLiveLink={hasLiveLink} onShare={onShare} />;
}
