import type { ProposalEvent } from "./activity";

export const VISITS_PER_PAGE = 5;
export type ActivityPeriod = "all" | "7" | "30";
export type ActivityVersion = { id: string; number: number; createdAt: string };
type Target = Pick<ProposalEvent, "kind" | "target"> & { versionId: string };
type TimedTarget = Target & { at: string };
export type VisitEvent = TimedTarget & { id: string; label: string };
export type VisitTarget = Target & { visits: number; label: string };
export type ProposalVisit = {
  firstAt: string;
  lastAt: string;
  eventCount: number;
  pageViews: number;
  events: VisitEvent[];
};

export type VisitActivity = {
  through: string;
  versions: ActivityVersion[];
  visitCount: number;
  matchingVisits: number;
  openCount: number;
  fileClicks: number;
  agreementClicks: number;
  latest: (TimedTarget & { label: string }) | null;
  targets: VisitTarget[];
  visits: ProposalVisit[];
};

/** The database returns keys; display names come only from the version served. */
export type StoredVisitActivity = Omit<VisitActivity, "through" | "latest" | "targets" | "visits"> & {
  latest: TimedTarget | null;
  targets: (Target & { visits: number })[];
  visits: (Omit<ProposalVisit, "events"> & { events: (TimedTarget & { id: string })[] })[];
};

const eventDescriptions: Record<ProposalEvent["kind"], string> = {
  open: "Opened the proposal",
  page: "Viewed page",
  comparable: "Viewed comparable",
  comparison: "Selected comparison",
  pdf: "Clicked the proposal PDF",
  document: "Clicked document",
  action: "Clicked link",
  agreement: "Clicked agreement link",
};

export function describeVisitEvent(event: Pick<VisitEvent, "kind" | "label">) {
  const verb = eventDescriptions[event.kind];
  if (event.kind === "open" || event.kind === "pdf") return verb;
  if (event.kind === "page") return `Viewed “${event.label}”`;
  if (event.kind === "comparison") return `Selected the ${event.label.toLowerCase()} comparison`;
  return `${verb} “${event.label}”`;
}
