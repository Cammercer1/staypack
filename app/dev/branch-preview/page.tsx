import { notFound } from "next/navigation";
import { LintRegressionPlayground } from "@/components/dev/LintRegressionPlayground";

export const metadata = { title: "Private branch preview", robots: { index: false, follow: false } };

export default async function BranchPreviewPage({ searchParams }: { searchParams: Promise<{ screen?: string }> }) {
  if (process.env.STAYPACK_BRANCH_PREVIEW !== "1") notFound();
  return <LintRegressionPlayground branchPreview startWithActivity={(await searchParams).screen === "proposal-activity"} />;
}
