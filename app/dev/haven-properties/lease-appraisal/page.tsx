import { notFound } from "next/navigation";
import { HavenLeaseAppraisalPlayground } from "@/components/dev/HavenLeaseAppraisalPlayground";
import { getLeaseAppraisalPlaygroundReport } from "@/lib/lease-appraisal/leaseAppraisalPlayground";
import { MultiPageProposal } from "@/components/digital-proposals/MultiPageProposal";
import { assignmentBrand, assignmentSchema } from "@/lib/digital-proposals/assignment";
import { proposalFromAppraisalReport } from "@/lib/digital-proposals/data";
import havenlyLease from "@/lib/digital-proposals/assignments/havenly-lease.json";
import hamilton from "@/lib/lease-appraisal/fixtures/haven-hamilton-lease-appraisal.json";
import type { FinalReportJson } from "@/lib/types";

export default async function DevHavenLeaseAppraisalPage({ searchParams }: {
  searchParams: Promise<{ view?: string; fixture?: string; page?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  const baseReport = getLeaseAppraisalPlaygroundReport();
  const { view, fixture, page } = await searchParams;
  if (view === "proposal" || view === "embedded") {
    const assignment = assignmentSchema.parse(havenlyLease);
    const report = fixture === "hamilton" ? hamilton as FinalReportJson : baseReport;
    const data = proposalFromAppraisalReport(report, "lease", "Jordan Taylor", assignment.defaults.templateId);
    // Synthetic contact details. No activity recording, publishing or live account access.
    data.agents = [{ name: "Shannyn Laird", role: "Founder", email: "leasing@example.com", phone: "",
      photoUrl: "/delivery/haven-properties/shannyn-laird.png" }];
    const proposal = <MultiPageProposal fullViewport={view === "proposal"} data={data} initialPage={page}
      draft={assignment.defaults} brand={assignmentBrand(assignment)} />;
    return view === "proposal" ? proposal : <div className="mx-auto max-w-3xl">{proposal}</div>;
  }

  return <HavenLeaseAppraisalPlayground baseReport={baseReport} />;
}
