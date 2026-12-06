import { AppraisalDashboard } from "@/components/appraisals/AppraisalDashboard";
import { DashboardOverview } from "@/components/dashboard/DashboardOverview";
import { StrDashboard } from "@/components/str-appraisals/StrDashboard";
import type { WorkspaceAppraisalKind, WorkspaceAppraisalRow } from "@/lib/appraisals/workspaceTypes";
import type { RegressionFixtures } from "./lintRegressionFixtures";

const examples = [
  { address: "12 Boardwalk Avenue, Sandy Bay", status: "Published", opens: 6, kind: "str", image: "property-exterior", recipient: "Preview Client" },
  { address: "4/18 Coastal Parade, North Beach", status: "Draft", opens: 0, kind: "lease", image: "property-interior", recipient: null },
  { address: "8/13 Montgomery Avenue, Main Beach", status: "Published · changes to share", opens: 0, kind: "sales", image: "proposal-property", recipient: null },
  { address: "2B/7 Fern Street, Harbour Point", status: "Published", opens: 1, kind: "str", image: "property-interior", recipient: "Jo Fisher" },
  { address: "Apartment 14, 123 Alexandra Esplanade, Mermaid Beach", status: "Ready to share", opens: 0, kind: "lease", image: null, recipient: null },
] as const;

export const appraisalListScreens = ["str-appraisals", "rental-appraisals", "sales-appraisals", "all-appraisals"] as const;

export function AppraisalListExamples({ screen, fixtures }: { screen: string; fixtures: RegressionFixtures }) {
  const kinds: Record<string, WorkspaceAppraisalKind | undefined> = { "str-appraisals": "str", "rental-appraisals": "lease", "sales-appraisals": "sales" };
  const kind = kinds[screen];
  const rows: WorkspaceAppraisalRow[] = examples.map((item, index) => {
    const id = `preview-appraisal-${index + 1}`;
    const updated = `2026-11-${20 - index}T03:00:00Z`;
    return {
      ...fixtures.appraisal, kind: kind ?? item.kind, report_id: id, recipient_name: item.recipient, updated_at: updated,
      proposal_status: item.status, proposal_opens: item.opens, last_opened: item.opens ? updated : null,
      report: { ...fixtures.report, id, updated_at: updated, listing: { ...fixtures.listing, property_address: item.address, hero_image_url: item.image ? `/marketing/${item.image}.webp` : null } },
    };
  });
  const counts = { draft: 1, ready: 1, published: 3, failed: 0, archived: 0 };
  const filters = { q: "", status: "all" as const, page: 1 };
  if (screen === "dashboard") return <DashboardOverview agencyName="Preview Agency" appraisals={rows} counts={counts} loadError={false} />;
  if (screen === "all-appraisals") return <AppraisalDashboard rows={rows} counts={counts} total={rows.length} filters={filters} />;
  return <StrDashboard rows={rows} kind={kind} counts={counts} total={rows.length} filters={filters} pageSize={20} />;
}
