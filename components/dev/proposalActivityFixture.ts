import { VISITS_PER_PAGE, type VisitActivity, type VisitEvent, type VisitTarget } from "@/lib/digital-proposals/visitActivity";

const hour = 3_600_000;
const version1 = "72000000-0000-4000-8000-000000000001";
const version2 = "72000000-0000-4000-8000-000000000002";
const actions = {
  open: ["open", "proposal", "Proposal opens"],
  cover: ["page", "property", "Your property"],
  estimate: ["page", "appraisal", "Rental appraisal"],
  evidence: ["page", "evidence", "Comparable rentals"],
  forecast: ["page", "forecast", "Revenue & occupancy"],
  next: ["page", "next-steps", "Next steps"],
  monthly: ["comparison", "monthly", "Monthly"],
  comp: ["comparable", "0", "Beachside apartment, Manly"],
  pdf: ["pdf", "proposal", "Proposal PDF"],
  file: ["document", "management-guide", "Management services guide.pdf"],
  agreement: ["agreement", "agreement", "Review management agreement"],
  email: ["action", "contact-email", "Email address"],
} as const;
type Action = keyof typeof actions;

export function createActivityExample(time: number, firstVisitOnly = false) {
  const versions = [
    { id: version2, number: 2, createdAt: new Date(time - 11 * 24 * hour).toISOString() },
    { id: version1, number: 1, createdAt: new Date(time - 40 * 24 * hour).toISOString() },
  ];
  function visit(hoursAgo: number, versionId: string, keys: Action[], spacing = 64_000): VisitEvent[] {
    return keys.map((key, index) => {
      const [kind, target, label] = actions[key];
      return { id: `visit-${hoursAgo}-${index}`, versionId, kind, target,
        label: versionId === version1 && key === "estimate" ? "Rental comparison" : label,
        at: new Date(time - hoursAgo * hour + index * spacing).toISOString() };
    });
  }
  const history = firstVisitOnly ? [visit(1, version1, ["cover", "open"], 134)] : [
    visit(1, version2, ["open", "cover", "estimate", "monthly", "next", "file", "agreement"]),
    visit(4, version2, ["open", "cover", "evidence", "comp", "estimate", "pdf"]),
    visit(28, version2, ["open", "estimate", "forecast", "next", "email"]),
    visit(74, version2, ["open", "cover", "estimate", "evidence"]),
    visit(101, version2, ["open", "cover"]),
    visit(205, version2, ["open", "estimate", "evidence", "next", "file"]),
    visit(360, version1, ["open", "cover", "estimate", "pdf"]),
    visit(780, version1, ["open", "cover", "forecast"]),
  ];
  return (params: URLSearchParams, published: boolean): VisitActivity => {
    const through = params.get("through") ?? new Date().toISOString();
    const period = params.get("period") ?? "all";
    const since = period === "all" ? -Infinity : Date.parse(through) - Number(period) * 24 * hour;
    const selectedVersion = params.get("version");
    const visits = (published ? history : []).map(events => {
      const selected = events.filter(event => (!selectedVersion || selectedVersion === event.versionId) && Date.parse(event.at) >= since && Date.parse(event.at) <= Date.parse(through));
      return { events: selected, firstAt: selected[0]?.at, lastAt: selected.at(-1)?.at, eventCount: selected.length, pageViews: selected.filter(e => e.kind === "page").length };
    }).filter(visit => visit.eventCount > 0);
    const all = visits.flatMap(visit => visit.events);
    const targets = new Map<string, VisitTarget>();
    for (const event of all.filter(e => ["page", "pdf", "document", "action", "agreement"].includes(e.kind))) {
      const key = `${event.versionId}:${event.kind}:${event.target}`;
      targets.set(key, { ...event, visits: (targets.get(key)?.visits ?? 0) + 1 });
    }
    const target = params.get("target");
    const matching = target ? visits.filter(visit => visit.events.some(event => event.target === target
      && event.kind === params.get("kind") && event.versionId === params.get("targetVersion"))) : visits;
    const offset = (Number(params.get("page") ?? 1) - 1) * VISITS_PER_PAGE;
    return { through, versions: published ? versions.filter(version => !firstVisitOnly || version.id === version1) : [], visitCount: visits.length, matchingVisits: matching.length, latest: visits[0]?.events.at(-1) ?? null,
      openCount: all.filter(e => e.kind === "open").length, agreementClicks: all.filter(e => e.kind === "agreement").length,
      fileClicks: all.filter(e => e.kind === "pdf" || e.kind === "document").length,
      targets: [...targets.values()].sort((a, b) => b.visits - a.visits || a.label.localeCompare(b.label)),
      visits: matching.slice(offset, offset + VISITS_PER_PAGE).map(visit => ({ ...visit, firstAt: visit.firstAt!, lastAt: visit.lastAt! })),
    };
  };
}
