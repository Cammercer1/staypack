import type { ReactNode } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { proposalBrandStyle } from "@/lib/digital-proposals/brandStyle";
import type { ProposalBrand } from "@/lib/digital-proposals/brand";
import { useProposalPageVisible } from "../PreparedProposalPage";
import type { AppraisalProposalData } from "@/lib/digital-proposals/appraisalData";
import styles from "./HavenlyAppraisal.module.css";

export function Assessment({ appraisal, address, brand }: { appraisal: AppraisalProposalData; address: string; brand: ProposalBrand }) {
  const { summary, highlights, methodology } = appraisal;
  if (!summary.trim() && !highlights.length && !methodology.trim()) return null;
  return <AppraisalDialog action={appraisal.kind === "sales" ? "Our assessment" : "How we arrived at the estimate"} label="Assessment" heading="Our assessment" address={address} brand={brand}>
    {summary && <p>{summary}</p>}
    {appraisal.kind === "sales" && highlights.length > 0 && <h3 className="mt-6 text-lg font-semibold">What we considered</h3>}
    {highlights.length > 0 && <ul>{highlights.map((point, i) => <li key={i}>{point}</li>)}</ul>}
    {appraisal.kind === "sales" && methodology && <h3 className="mt-6 mb-2 text-lg font-semibold">How we assessed the price</h3>}
    {methodology && <p className="text-sm text-(--proposal-muted)">{methodology}</p>}
  </AppraisalDialog>;
}

export function AppraisalDialog({ action, heading, label, address, brand, children }: {
  action: string; heading: string; label: string; address: string; brand: ProposalBrand; children: ReactNode;
}) {
  const visible = useProposalPageVisible();
  return <Dialog key={visible ? "visible" : "hidden"}>
    <DialogTrigger className={styles.readMore}>{action} <ArrowUpRight size={17} aria-hidden="true" /></DialogTrigger>
    <DialogContent showCloseButton={false} style={proposalBrandStyle(brand)}
      className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-none bg-(--proposal-bg) p-0 font-[family-name:var(--proposal-body)] text-(--proposal-text) sm:max-w-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-current/15 px-6 py-5 sm:px-8">
        <div>
          <DialogTitle className="text-2xl font-medium tracking-tight sm:text-3xl">{heading}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-(--proposal-muted) [overflow-wrap:anywhere]">{address}</DialogDescription>
        </div>
        <DialogClose aria-label={`Close ${label.toLowerCase()}`} className="-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center hover:bg-(--proposal-surface)">
          <X size={20} aria-hidden="true" />
        </DialogClose>
      </div>
      <div role="region" aria-label={`${label} details`} tabIndex={0} className={styles.notes}>
        {children}
      </div>
    </DialogContent>
  </Dialog>;
}
