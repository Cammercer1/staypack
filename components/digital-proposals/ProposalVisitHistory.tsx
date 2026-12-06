import { useState, type RefObject } from "react";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Eye, FileDown, FileText, Link2, MousePointer2, Signature, X } from "lucide-react";
import { describeVisitEvent, VISITS_PER_PAGE, type ActivityVersion, type ProposalVisit, type VisitActivity, type VisitEvent, type VisitTarget } from "@/lib/digital-proposals/visitActivity";

const day = new Intl.DateTimeFormat("en-AU", { year: "numeric", month: "short", day: "numeric", timeZone: "Australia/Sydney" });
const time = new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZone: "Australia/Sydney" });
export function activityDate(value: string) { return day.format(new Date(value)); }
function activityTime(value: string) { return time.format(new Date(value)); }
export function activityDateTime(value: string) { return `${activityDate(value)} · ${activityTime(value)}`; }

const eventIcons = { open: Eye, page: FileText, comparable: Eye, comparison: MousePointer2, pdf: FileDown, document: FileDown, action: ArrowUpRight, agreement: Signature };

function VersionLabel({ versions, id }: { versions: ActivityVersion[]; id: string }) {
  const version = versions.find(item => item.id === id);
  return version ? <span className="text-xs font-normal text-base-content/70">Version {version.number}</span> : null;
}

function sameTarget(event: Pick<VisitTarget, "versionId" | "kind" | "target">, selected?: VisitTarget) {
  return event.versionId === selected?.versionId && event.kind === selected.kind && event.target === selected.target;
}

// The public viewer sends the open and its page together. Network arrival can be reversed.
function visitSteps(visit: ProposalVisit) {
  const steps: { event: VisitEvent; text: string }[] = [];
  for (let index = 0; index < visit.events.length; index++) {
    const event = visit.events[index];
    const next = visit.events[index + 1];
    if (index === 0 && visit.eventCount === visit.events.length && next && next.versionId === event.versionId
      && ((event.kind === "open" && next.kind === "page") || (event.kind === "page" && next.kind === "open"))
      && Math.abs(Date.parse(next.at) - Date.parse(event.at)) <= 2_000) {
      const page = event.kind === "page" ? event : next;
      steps.push({ event: page, text: `Opened the proposal on “${page.label}”` });
      index++;
    } else {
      steps.push({ event, text: describeVisitEvent(event) });
    }
  }
  return steps;
}

function VisitTimeline({ steps, visit, versions, target }: {
  steps: ReturnType<typeof visitSteps>; visit: ProposalVisit; versions: ActivityVersion[]; target?: VisitTarget;
}) {
  const crossesMidnight = activityDate(visit.firstAt) !== activityDate(visit.lastAt);
  return <ol aria-label="Actions in time order" className="space-y-1">
    {steps.map(({ event, text }) => {
      const Icon = eventIcons[event.kind];
      return <li key={event.id} className="grid grid-cols-[4.25rem_1rem_minmax(0,1fr)] items-baseline gap-x-2 py-1 text-sm">
        <time dateTime={event.at} className="text-xs tabular-nums text-base-content/70">{crossesMidnight && <>{activityDate(event.at)}<br /></>}{activityTime(event.at)}</time>
        <Icon size={14} aria-hidden="true" className="mt-0.5 self-start text-base-content/65" />
        <span className={sameTarget(event, target) ? "min-w-0 font-semibold text-primary [overflow-wrap:anywhere]" : "min-w-0 [overflow-wrap:anywhere]"}>{text}{versions.length > 1 && <span className="ml-2"><VersionLabel versions={versions} id={event.versionId} /></span>}</span>
      </li>;
    })}
  </ol>;
}

export function SingleVisitActivity({ visit, activity }: { visit: ProposalVisit; activity: VisitActivity }) {
  const steps = visitSteps(visit);
  const only = steps.length === 1 ? steps[0] : null;
  const Icon = only ? eventIcons[only.event.kind] : Eye;
  const version = visit.events.every(event => event.versionId === visit.events[0].versionId) ? visit.events[0].versionId : undefined;
  return <section aria-label="Visit history" className="mt-4 border-t border-base-300 pt-5">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 @min-[580px]/activity:grid-cols-[auto_minmax(0,1fr)_auto]">
      <span aria-hidden="true" className="row-span-2 flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-content"><Icon size={19} /></span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-primary">1 visit</p>
        <h3 className="mt-1 text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{only ? only.text : "Actions during this visit"}</h3>
        {only && (only.event.kind === "page" || only.event.kind === "open") && <p className="mt-1 text-sm text-base-content/70">No link or file clicks recorded.</p>}
      </div>
      <div className="col-start-2 text-xs leading-relaxed text-base-content/75 @min-[580px]/activity:col-start-3 @min-[580px]/activity:row-start-1 @min-[580px]/activity:text-right">
        <time dateTime={visit.firstAt}>{activityDateTime(visit.firstAt)} Sydney time</time>
        {version && activity.versions.length > 1 && <span className="ml-2"><VersionLabel versions={activity.versions} id={version} /></span>}
      </div>
    </div>
    {!only && <div className="mt-3"><VisitTimeline steps={steps} visit={visit} versions={version ? [] : activity.versions} /></div>}
  </section>;
}

function VisitRow({ visit, versions, expanded, target }: { visit: ProposalVisit; versions: ActivityVersion[]; expanded: boolean; target?: VisitTarget }) {
  const steps = visitSteps(visit);
  const last = steps.at(-1)!;
  const singleVersion = visit.events.every(event => event.versionId === last.event.versionId) && visit.eventCount === visit.events.length;
  return <details open={expanded} className="group/visit border-t border-base-300">
    <summary className="flex min-h-16 cursor-pointer items-center justify-between gap-3 rounded-sm py-3 focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
      <span className="min-w-0">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <time dateTime={visit.lastAt} className="text-sm font-semibold tabular-nums">{activityDateTime(visit.lastAt)}</time>
          {singleVersion && versions.length > 1 && <VersionLabel versions={versions} id={last.event.versionId} />}
        </span>
        <span className="mt-1 block text-sm leading-snug text-base-content/75 [overflow-wrap:anywhere]">{last.text}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-xs text-base-content/70">
        <span className="hidden sm:inline">{visit.pageViews} page {visit.pageViews === 1 ? "view" : "views"}</span>
        <ChevronDown size={17} aria-hidden="true" className="group-open/visit:rotate-180" />
      </span>
    </summary>
    <div className="mb-4 rounded-xl bg-base-200/55 p-4">
      <p className="mb-3 text-xs font-medium text-base-content/75">
        {visit.eventCount > visit.events.length ? `Showing ${visit.events.length} of ${visit.eventCount} recorded actions` : `${visit.eventCount} recorded ${visit.eventCount === 1 ? "action" : "actions"}`}
        {" · "}{visit.pageViews} page {visit.pageViews === 1 ? "view" : "views"}
      </p>
      <VisitTimeline steps={steps} visit={visit} versions={singleVersion ? [] : versions} target={target} />
    </div>
  </details>;
}

export function ProposalVisitHistory({ activity, page, onPage, target, onClear, heading, loading }: {
  activity: VisitActivity; page: number; onPage: (page: number) => void; target?: VisitTarget;
  onClear: () => void; heading: RefObject<HTMLHeadingElement | null>; loading: boolean;
}) {
  const pages = Math.ceil(activity.matchingVisits / VISITS_PER_PAGE);
  return <section aria-label="Visit history" className="min-w-0">
    <h3 ref={heading} tabIndex={-1} className="w-fit scroll-mt-5 rounded-sm text-xl font-semibold focus-visible:outline-2 focus-visible:outline-primary">Visit history</h3>
    {target ? <div className="my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-accent px-3 text-sm text-accent-content">
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">{activity.matchingVisits} {activity.matchingVisits === 1 ? "visit" : "visits"} with {target.kind === "page" ? "a view of" : "a click on"} <strong>{target.kind === "pdf" ? "the proposal PDF" : target.label}</strong>
        {activity.versions.length > 1 && <> · <VersionLabel versions={activity.versions} id={target.versionId} /></>}</p>
      <button className="du-btn du-btn-sm du-btn-ghost min-h-11" type="button" onClick={onClear}><X size={14} aria-hidden="true" />Clear</button>
    </div> : <p className="mt-1 mb-4 text-sm text-base-content/70">Newest visits first · Sydney time</p>}
    {activity.visits.map((visit, index) => <VisitRow key={`${visit.events[0].id}:${target?.versionId ?? ""}:${target?.kind ?? ""}:${target?.target ?? ""}`} visit={visit} versions={activity.versions} expanded={index === 0} target={target} />)}
    {pages > 1 && <nav aria-label="Visit history pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-base-300 pt-3">
      <span className="text-xs tabular-nums text-base-content/70">Visits {(page - 1) * VISITS_PER_PAGE + 1}–{Math.min(page * VISITS_PER_PAGE, activity.matchingVisits)} of {activity.matchingVisits}</span>
      <div className="flex gap-1">
        <button type="button" className="du-btn du-btn-sm du-btn-ghost min-h-11" disabled={loading || page === 1} onClick={() => onPage(page - 1)}><ChevronLeft size={15} aria-hidden="true" />Newer</button>
        <button type="button" className="du-btn du-btn-sm du-btn-ghost min-h-11" disabled={loading || page >= pages} onClick={() => onPage(page + 1)}>Older<ChevronRight size={15} aria-hidden="true" /></button>
      </div>
    </nav>}
  </section>;
}

export function ActivityBreakdown({ activity, selected, onSelect }: { activity: VisitActivity; selected?: VisitTarget; onSelect: (target: VisitTarget) => void }) {
  const [showAll, setShowAll] = useState(false);
  const pageTargets = activity.targets.filter(item => item.kind === "page");
  const actions = activity.targets.filter(item => item.kind !== "page");
  return <aside aria-label="Proposal engagement" className="min-w-0 space-y-6">
    <section aria-label="Most viewed pages">
      <h3 className="text-lg font-semibold">Most viewed pages</h3>
      <p className="mt-1 mb-2 text-sm text-base-content/70">Select a page to see the visits that viewed it.</p>
      {pageTargets.length ? <>
        <ol>{(showAll ? pageTargets : pageTargets.slice(0, 4)).map(item => <li key={`${item.versionId}:${item.target}`}>
          <button type="button" aria-pressed={sameTarget(item, selected)} onClick={() => onSelect(item)}
            className="group/page block min-h-11 w-full rounded-md px-1 py-2 text-left hover:bg-base-200/60 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-accent">
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere]"><span className="group-hover/page:underline">{item.label}</span>{activity.versions.length > 1 && <span className="ml-2"><VersionLabel versions={activity.versions} id={item.versionId} /></span>}</span>
              <span className="shrink-0 font-medium tabular-nums">{item.visits}<span className="sr-only"> visits</span></span>
            </span>
            <progress aria-hidden="true" value={item.visits} max={activity.visitCount} className="du-progress mt-1.5 block h-1.5 w-full" />
          </button>
        </li>)}</ol>
        {pageTargets.length > 4 && <button type="button" aria-expanded={showAll} className="du-btn du-btn-sm du-btn-ghost min-h-11" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer pages" : `Show top ${pageTargets.length} pages`}<ChevronDown size={15} aria-hidden="true" className={showAll ? "rotate-180" : ""} />
        </button>}
      </> : <p className="text-sm text-base-content/70">No page views recorded in this selection.</p>}
    </section>
    <section aria-label="Link and file clicks" className="border-t border-base-300 pt-5">
      <h3 className="text-lg font-semibold">Link and file clicks</h3>
      {actions.length ? <ul className="mt-2 divide-y divide-base-300">{actions.map(item => {
        const Icon = item.kind === "agreement" ? Signature : item.kind === "action" ? Link2 : FileDown;
        return <li key={`${item.versionId}:${item.kind}:${item.target}`}>
          <button type="button" aria-pressed={sameTarget(item, selected)} onClick={() => onSelect(item)}
            className="group/action flex min-h-11 w-full items-start gap-2.5 rounded-md px-1 py-3 text-left text-sm hover:bg-base-200/60 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-accent">
            <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-base-content/65" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="group-hover/action:underline">{item.kind === "pdf" ? "Proposal PDF" : item.label}</span>
              <span className="mt-0.5 block text-xs text-base-content/70">{item.kind === "agreement" ? "Agreement link" : item.kind === "action" ? "Link" : "File"}{activity.versions.length > 1 && <> · <VersionLabel versions={activity.versions} id={item.versionId} /></>}</span>
            </span>
            <span className="shrink-0 text-xs tabular-nums">{item.visits} {item.visits === 1 ? "click" : "clicks"}</span>
          </button>
        </li>;
      })}</ul> : <p className="mt-2 text-sm text-base-content/70">No link or file clicks recorded in this selection.</p>}
    </section>
  </aside>;
}
