import { notFound } from "next/navigation";
import { MultiPageProposal } from "@/components/digital-proposals/MultiPageProposal";
import { assignmentBrand, assignmentSchema } from "@/lib/digital-proposals/assignment";
import { proposalFromAppraisalReport } from "@/lib/digital-proposals/data";
import havenlySales from "@/lib/digital-proposals/assignments/havenly-sales.json";
import { havenlySalesExample } from "@/lib/sales-appraisal/havenlySalesExample";

export default async function DevHavenSalesAppraisalPage({ searchParams }: {
  searchParams: Promise<{ view?: string; fixture?: string; page?: string }>;
}) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { view, fixture, page } = await searchParams;
  const assignment = assignmentSchema.parse(havenlySales);
  const report = havenlySalesExample(fixture === "mixed");
  const data = proposalFromAppraisalReport(report, "sales", "Jordan Taylor", assignment.defaults.templateId);
  data.agents = [{ name: "Shannyn Laird", role: "Founder", email: "sales@example.com", phone: "",
    photoUrl: "/delivery/haven-properties/shannyn-laird.png" }];
  const proposal = <MultiPageProposal fullViewport={view !== "embedded"} data={data} initialPage={page}
    draft={assignment.defaults} brand={assignmentBrand(assignment)} />;
  return view === "embedded" ? <div className="mx-auto max-w-3xl">{proposal}</div> : proposal;
}
