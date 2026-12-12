import type { ProposalPage } from "@/lib/digital-proposals/template";

export async function preloadHavenlySalesPage(kind: ProposalPage["kind"]) {
  switch (kind) {
    case "comparison": await import("./havenly/SalesEstimate"); break;
    case "evidence": await import("./havenly/SalesEvidence"); break;
    case "text": await import("./havenly/SalesCampaign"); break;
    default: await preloadHavenlyLeasePage(kind);
  }
}

/** The rental estimate does not use the short-term rental chart library. */
export async function preloadHavenlyLeasePage(kind: ProposalPage["kind"]) {
  switch (kind) {
    case "comparison": await import("./havenly/LeaseEstimate"); break;
    case "evidence": await import("./havenly/LeaseEvidence"); break;
    case "next_steps": await import("./havenly/HavenlyNextSteps"); break;
    default: await preloadProposalPage(kind);
  }
}

/** Import only: no mounting, page tracking, PDF generation or document requests. */
export async function preloadProposalPage(kind: ProposalPage["kind"]) {
  switch (kind) {
    case "comparison":
      await import("./ProposalComparison");
      await (await import("./ProposalChart")).preloadProposalCharts();
      break;
    case "forecast":
      await import("./YearlyForecast");
      await (await import("./ProposalChart")).preloadProposalCharts();
      break;
    case "evidence": await import("./ComparableListings"); break;
    case "service": await import("./ProposalManagementService"); break;
  }
}
