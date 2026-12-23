import { finalizeComparables } from "@/lib/appraisals/finalizeComparables";
import { buildSalesAppraisalReport } from "@/lib/sales-appraisal/buildSalesAppraisalReport";
import { mergeAppraisalResults, resolveAppraisalInput } from "@/lib/appraisals/resolveAppraisalInput";
import { appraisalEvidenceSchema, appraisalPropertySchema, editAppraisalEvidence } from "@/lib/appraisals/workspaceInputs";
import type { WorkspaceAppraisal } from "@/lib/appraisals/workspaceTypes";
import { defaultAssignment } from "@/lib/digital-proposals/assignment";
import { currentProposalAgentId } from "@/lib/digital-proposals/agents";
import { proposalFromAppraisalReport } from "@/lib/digital-proposals/data";
import { isPdf, safeDocumentName, type ProposalVersionSummary, type ProposalWorkspace } from "@/lib/digital-proposals/workspace";
import { buildLeaseAppraisalReport } from "@/lib/lease-appraisal/buildLeaseAppraisalReport";
import { addressSearch } from "@/lib/listings/addressSearch";
import { recipientSchema, recipientPayload } from "@/lib/str-appraisals/validation";
import type { Listing } from "@/lib/types";
import type { RegressionFixtures } from "./lintRegressionFixtures";

export function appraisalPreviewDraft(data: RegressionFixtures, id: string, listing: Listing, kind: "lease" | "sales"): WorkspaceAppraisal {
  return { ...data.appraisal, kind, report_id: id, inputs_json: { version: 1, listing },
    updated_at: listing.updated_at, document_json: null, input_revision: 1, document_revision: null };
}

// In-memory only. The blocked API routes of a branch preview are never contacted.
export function appraisalPreview(data: RegressionFixtures, kind: "lease" | "sales") {
  const photos = ["property-exterior", "property-interior", "proposal-property"].map(name =>
    new URL("/marketing/" + name + ".webp", window.location.origin).href);
  const saved = { ...data.listing, property_address: "21 Sample Avenue", hero_image_url: photos[0], selected_image_urls: photos };
  const evidence = finalizeComparables(resolveAppraisalInput(data.listing), kind);
  evidence.salesComps = evidence.salesComps?.map((comp, i) => ({ ...comp, imageUrl: photos[i % photos.length] }));
  saved.scraped_listing_json = mergeAppraisalResults(saved, kind, evidence);
  const address = "78 Sample Street, Manly NSW 2095";
  const candidate = { source: "domain", address, streetAddress: "78 Sample Street", suburb: "Manly", state: "NSW", postcode: "2095" };
  const agency = { ...data.agency, name: "Sample Agency", default_disclaimer: "" };
  const assignment = defaultAssignment(agency, kind);
  const availableAgents = ["Alex Morgan", "Taylor Lee", "Sam Rivera"].map(name => ({
    id: crypto.randomUUID(), name, email: `${name.split(" ")[0].toLowerCase()}@example.test`, role: "Property manager", phone: "", photoUrl: "",
  }));
  const now = () => new Date().toISOString();
  // Exercise the same historical gallery and explicit photo opt-in as a fresh address.
  const plan = new URL("/collateral/refined-floor-plan-preview.png", window.location.origin).href;
  let listing: Listing = { ...saved, id: "new-" + kind, property_address: candidate.streetAddress, listing_url: null,
    listing_description: "", listing_title: "", hero_image_url: null, selected_image_urls: [],
    scraped_listing_json: {
      images: [...photos, plan], agents: [], confidence: "high",
      warnings: ["Historical photos are dated 2025-06-13. Review them before use."],
      propertyLookup: { source: "domain", matchedAt: now(), media: [
        ...photos.map(url => ({ url, role: "photo" as const, current: false, date: "2025-06-13", fromSale: true })),
        { url: plan + "?previous", role: "floor_plan", current: false, date: "2023-01-09" },
        { url: plan, role: "floor_plan", current: false, date: "2025-06-13", planCheck: "floor_plan" },
      ] },
    } };
  let appraisal = appraisalPreviewDraft(data, "mock-" + kind, listing, kind);
  let revision = 0;
  let draft: ProposalWorkspace["draft"] = null;
  const versions: ProposalVersionSummary[] = [];
  const attachments: ProposalWorkspace["attachments"] = [];
  const stale = () => Response.json({ error: "This draft has changed. Reload to try again." }, { status: 409 });
  return async (url: URL, method: string, body: Record<string, unknown>, form?: FormData) => {
    const path = url.pathname;
    if (path === "/api/properties") return Response.json({ properties: [saved].filter(addressSearch(url.searchParams.get("q") ?? "").matches) });
    if (path === "/api/listings/" + saved.id) return Response.json({ listing: saved });
    if (path === "/api/listings/address-suggestions") return Response.json(body.action === "select" ? { address } :
      { suggestions: [{ address, mainText: candidate.streetAddress, secondaryText: "Manly NSW 2095", placeId: "sample" }] });
    if (path === "/api/listings/lookup") return Response.json(body.action === "search" ? { candidates: [candidate] } : { draft: listing });
    if (path === "/api/listings") {
      listing = { ...listing, ...body, updated_at: now() };
      return Response.json({ listing });
    }
    if (path === "/api/appraisals") {
      if (body.listing_id === saved.id) listing = saved;
      appraisal = appraisalPreviewDraft(data, String(body.request_id), listing, kind);
      return Response.json({ report: { id: appraisal.report_id } });
    }
    const root = "/api/appraisals/" + appraisal.report_id;
    if (!path.startsWith(root)) return null;
    if (body.expected_updated_at && body.expected_updated_at !== listing.updated_at) return stale();
    const route = path.slice(root.length);
    if (!route && method === "PATCH") {
      const contact = recipientPayload(recipientSchema.parse(body.recipient));
      listing = { ...listing, updated_at: now() };
      appraisal = { ...appraisal, updated_at: listing.updated_at, recipient_mode: contact.mode === "named" ? "named" : "general",
        recipient_name: contact.name, recipient_email: contact.email, recipient_phone: contact.phone };
      return Response.json({ appraisal });
    }
    if (route === "/evidence/enrich") return Response.json({ job: { id: "search", status: "pending" } }, { status: 202 });
    if (route === "/evidence/jobs/search") {
      listing = { ...listing, updated_at: now(), scraped_listing_json: mergeAppraisalResults(listing, kind, {
        ...resolveAppraisalInput(listing), ...(kind === "lease"
          ? { rentalAppraisal: evidence.rentalAppraisal, rentalComps: evidence.rentalComps }
          : { salesAppraisal: evidence.salesAppraisal, salesComps: evidence.salesComps }),
      }) };
      appraisal = { ...appraisal, updated_at: listing.updated_at, input_revision: appraisal.input_revision + 1 };
      return Response.json({ listing, job: { id: "search", status: "completed" } });
    }
    if (route === "/property" || route === "/evidence/data") {
      const edited = route === "/property" ? { ...listing, ...appraisalPropertySchema.parse(body.property) }
        : editAppraisalEvidence(listing, kind, appraisalEvidenceSchema.parse(body));
      listing = { ...edited, updated_at: now() };
      appraisal = { ...appraisal, input_revision: appraisal.input_revision + 1, updated_at: listing.updated_at };
      return Response.json({ appraisal, listing });
    }
    if (route === "/prepare") {
      const report = kind === "sales" ? buildSalesAppraisalReport({ listing, agency, report: data.sales, parsed: resolveAppraisalInput(listing),
        templateId: "classic-sales-appraisal", resolvedAgents: [], agencyAgents: [data.agent] }) : buildLeaseAppraisalReport({ listing, agency, report: data.lease, parsed: resolveAppraisalInput(listing),
        templateId: "classic-lease-appraisal", resolvedAgents: [], agencyAgents: [data.agent] });
      listing = { ...listing, updated_at: now() };
      appraisal = { ...appraisal, updated_at: listing.updated_at, document_json: report, document_revision: appraisal.input_revision };
      return Response.json({ appraisal });
    }
    if (route === "/proposal/attachments" && method === "POST") {
      const file = form?.get("file");
      if (!(file instanceof File) || !isPdf(new Uint8Array(await file.slice(0, 6).arrayBuffer()))) {
        return Response.json({ error: "Choose a valid PDF." }, { status: 400 });
      }
      // The synthetic preview keeps only metadata in memory, never the file contents.
      const attachment = { id: crypto.randomUUID(), name: safeDocumentName(file.name), byte_size: file.size };
      attachments.push(attachment);
      return Response.json({ attachment });
    }
    if (route === "/proposal" && method === "PUT") {
      if (body.revision !== revision) return stale();
      draft = body.draft as ProposalWorkspace["draft"];
      return Response.json({ draft, revision: ++revision });
    }
    if (route === "/proposal" && appraisal.document_json) {
      return Response.json({ assignment, draft, revision, versions, sourceFingerprint: appraisal.updated_at, attachments, availableAgents,
        currentAgentId: currentProposalAgentId(availableAgents, "alex@example.test"),
        data: proposalFromAppraisalReport(appraisal.document_json, kind, appraisal.recipient_name, assignment.defaults.templateId),
        needsEvidenceReview: appraisal.input_revision !== appraisal.document_revision });
    }
    if (route === "/proposal/publish") {
      if (body.revision !== revision || body.sourceFingerprint !== appraisal.updated_at) return stale();
      versions.unshift({ id: crypto.randomUUID(), path: "/proposal/" + "a".repeat(64), draft_revision: revision,
        source_fingerprint: appraisal.updated_at, pdf_status: "pending", created_at: now(), revoked_at: null });
      return Response.json({ version: versions[0] });
    }
    const version = versions.find(item => item.id === body.versionId);
    if (route === "/proposal/pdf" && version) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      version.pdf_status = "ready";
      return Response.json({ status: "ready" });
    }
    if (route === "/proposal/revoke" && version) {
      version.revoked_at = now();
      return Response.json({ revokedAt: version.revoked_at });
    }
    return null;
  };
}
