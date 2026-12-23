import { IntentLink } from "@/components/app-shell/IntentLink";
import { cn } from "@/lib/utils";
import { ListingThumbnail } from "@/components/listings/ListingThumbnail";
import { appraisalKindLabels, appraisalPath, type WorkspaceAppraisalKind } from "@/lib/appraisals/workspaceTypes";
import { appraisalStatusLabel, type StrAppraisalRow } from "@/lib/str-appraisals/types";
import { AppraisalActivityLink } from "./AppraisalActivityLink";

type Row = StrAppraisalRow & { kind?: WorkspaceAppraisalKind };
const columns = "@min-[46rem]/appraisals:grid-cols-[minmax(0,1fr)_9rem_6.75rem_7.75rem]";
const date = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Sydney" });

export function AppraisalList({ rows, kind, recent = false }: { rows: Row[]; kind?: WorkspaceAppraisalKind; recent?: boolean }) {
  return <div className={cn("@container/appraisals min-w-0", !recent && "overflow-hidden rounded-2xl border border-base-300 bg-base-100")}>
    <div aria-hidden="true" className={cn("hidden items-center gap-x-5 border-b border-base-300 bg-base-200/45 px-5 py-3 text-xs font-semibold text-base-content/75 @min-[46rem]/appraisals:grid", columns)}>
      <span>Property</span><span>Proposal status</span><span>Updated</span><span>Client activity</span>
    </div>
    <ul aria-label={recent ? "Recent appraisal list" : "Appraisal list"} className="divide-y divide-base-300">
      {rows.map(row => {
        const product = kind ?? row.kind ?? "str";
        const address = row.report.listing.property_address || "Untitled property";
        const cover = row.cover_image_url === undefined ? row.report.listing.hero_image_url : row.cover_image_url;
        const status = row.proposal_status === "Ready to share" ? "Ready to publish" : row.proposal_status || appraisalStatusLabel(row.report.status);
        const hasChanges = status === "Published · changes to share";
        const published = hasChanges || row.proposal_status === "Published";
        const updated = row.updated_at > row.report.updated_at ? row.updated_at : row.report.updated_at;
        return <li key={row.report_id} className={cn("relative isolate grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,44%)] items-center gap-x-3 gap-y-1 bg-base-100 px-4 py-4 hover:bg-base-200/55 focus-within:bg-base-200/55 @min-[46rem]/appraisals:gap-x-5 @min-[46rem]/appraisals:px-5", columns)}>
          <div className="col-span-2 mb-2 flex min-w-0 items-center gap-3 @min-[46rem]/appraisals:col-span-1 @min-[46rem]/appraisals:mb-0">
            <ListingThumbnail emptyLabel="No cover photo" src={cover} address={address} className="h-14 w-16 @min-[46rem]/appraisals:w-20" />
            <div className="min-w-0">
              {!kind && <p className="mb-0.5 text-xs text-base-content/70">{appraisalKindLabels[product]} appraisal</p>}
              <h3 className="text-base font-semibold leading-snug [overflow-wrap:anywhere]">
                <IntentLink href={appraisalPath(row.report_id, product)}
                  aria-label={`Open ${appraisalKindLabels[product].toLowerCase()} appraisal at ${address}${row.recipient_name ? `, prepared for ${row.recipient_name}` : ""}`}
                  className="underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary">{address}</IntentLink>
              </h3>
              <p className="mt-0.5 text-sm text-base-content/75 [overflow-wrap:anywhere]">{row.recipient_name ? `Prepared for ${row.recipient_name}` : "General use"}</p>
              {row.report.listing.status === "archived" && <p className="mt-1 text-xs text-base-content/70">Property archived</p>}
            </div>
          </div>
          <div className="col-start-1 row-start-2 min-w-0 @min-[46rem]/appraisals:col-start-2 @min-[46rem]/appraisals:row-start-1">
            <span className={cn("du-badge du-badge-sm h-auto min-h-5 max-w-full px-2 py-0.5 text-left leading-tight whitespace-normal [overflow-wrap:anywhere]", published ? "border-transparent bg-accent text-accent-content" : "border-base-300 bg-base-100 text-base-content")}>{hasChanges ? "Published" : status}</span>
            {hasChanges && <p className="mt-1 text-xs leading-snug text-base-content/75">Changes to share</p>}
          </div>
          <time dateTime={updated} className="col-start-1 row-start-3 text-xs text-base-content/75 @min-[46rem]/appraisals:col-start-3 @min-[46rem]/appraisals:row-start-1 @min-[46rem]/appraisals:text-sm">
            <span className="@min-[46rem]/appraisals:sr-only">Updated </span>{date.format(new Date(updated))}
          </time>
          <div className="col-start-2 row-span-2 row-start-2 min-w-0 justify-self-stretch @min-[46rem]/appraisals:col-start-4 @min-[46rem]/appraisals:row-span-1 @min-[46rem]/appraisals:row-start-1">
            <AppraisalActivityLink row={row} published={published} />
            {recent && row.last_opened && <p className="mt-1 text-xs leading-snug text-base-content/70">Last opened <time dateTime={row.last_opened}>{date.format(new Date(row.last_opened))}</time></p>}
          </div>
        </li>;
      })}
    </ul>
  </div>;
}
