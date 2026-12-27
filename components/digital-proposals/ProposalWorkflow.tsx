"use client";
import { useAppraisalRoutes } from "@/components/appraisals/AppraisalRoutes";
import { AppraisalStepPanel, AppraisalStepTabs } from "@/components/appraisals/AppraisalStepTabs";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ArrowDown, ArrowRight, ArrowUp, ChevronRight, Eye, Images, LayoutList, Paperclip, Pencil, X } from "lucide-react";
import { uploadProposalPhotos } from "./uploadProposalPhotos";
import { photoDate } from "@/lib/listings/photoGroups";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { UnsavedListingGuard } from "@/components/listings/UnsavedListingGuard";
import { applyAssignment, assignmentBrand } from "@/lib/digital-proposals/assignment";
import { DEFAULT_PROPOSAL_DRAFT, EMPTY_FORECAST_GUIDANCE, needsProposalNextSteps, proposalPagesForData, validateProposalDraft, type ProposalDraft } from "@/lib/digital-proposals/template";
import type { ProposalWorkspace } from "@/lib/digital-proposals/workspace";
import { MultiPageProposal } from "./MultiPageProposal";
import { ProposalDocumentsEditor, ProposalPagesEditor, ProposalSharePanel, proposalFetch } from "./ProposalWorkspaceControls";
import { currentProposalPublication } from "@/lib/digital-proposals/shareState";
import { ProposalActivity } from "./ProposalActivity";
import { ProposalAgentPicker } from "./ProposalAgentPicker";
import { withProposalAgents } from "@/lib/digital-proposals/agents";
import { ProposalCoverSummary } from "./ProposalCoverSummary";
import { usePhotoWatermarks } from "@/components/listings/usePhotoWatermarks";
import { ProposalPhotoPicker } from "./ProposalPhotoPicker";
import { withProposalPhotos, type ProposalPhotoSelection } from "@/lib/digital-proposals/photos";
import { createProposalDraftSaver, mergeSavedProposalDraft, PROPOSAL_AUTOSAVE_DELAY, type SavedProposalDraft } from "./proposalDraftSaver";

export type ProposalWorkflowHandle = { savePendingEdits: () => Promise<boolean> };
export const ProposalWorkflow = forwardRef<ProposalWorkflowHandle, {
  reportId: string; stage: "proposal" | "share"; disabled?: boolean; refreshKey?: string;
  initialWorkspace?: ProposalWorkspace; onInitialWorkspaceUsed?: () => void;
  customerPanel?: ReactNode;
  reviewAndShare?: boolean;
  saveInitialDraft?: boolean;
  onReviewEvidence?: () => void;
  onContinue?: () => void; onBusyChange?: (busy: boolean) => void;
}>(function ProposalWorkflow({ reportId, stage, disabled, refreshKey, initialWorkspace, onInitialWorkspaceUsed, customerPanel, saveInitialDraft = false, reviewAndShare = false, onContinue, onReviewEvidence, onBusyChange }, ref) {
  const paths = useAppraisalRoutes(reportId);
  const [workspace, setWorkspace] = useState<ProposalWorkspace | null>(null);
  const sourceKey = `${reportId}:${refreshKey ?? ""}`;
  const prepared = useRef(initialWorkspace ? { key: sourceKey, value: initialWorkspace } : null);
  const preparedConsumed = useRef(onInitialWorkspaceUsed);
  const [loadedSourceKey, setLoadedSourceKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
  const [section, setSection] = useState<"content" | "preview">(reviewAndShare ? "preview" : "content");
  const sharingPanel = useRef<HTMLDivElement>(null);
  const documentsPreview = useRef<HTMLDivElement>(null);
  const [documentsPreviewRevision, setDocumentsPreviewRevision] = useState(0);
  const [shareTab, setShareTab] = useState("share");
  const [customising, setCustomising] = useState(false);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [photoPreviewRevision, setPhotoPreviewRevision] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [committing, setCommitting] = useState(false);
  const busy = uploading || committing;
  const [sharing, setSharing] = useState(false);
  const loading = loadedSourceKey !== sourceKey && loadError?.key !== sourceKey;
  // An early step change calls savePendingEdits. Keep navigation waiting until
  // the saved draft has loaded, otherwise that first click is silently rejected.
  useEffect(() => { onBusyChange?.(loading || busy || savingDraft || sharing); }, [loading, busy, savingDraft, sharing, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const commits = useRef(0);
  const loaded = useRef(false);
  const form = useForm<ProposalDraft>({ defaultValues: DEFAULT_PROPOSAL_DRAFT });
  const draft = useWatch({ control: form.control }) as ProposalDraft;
  // A property can have dozens of historical photos. Only download the
  // proposal selection here. The open picker checks its own visible sets.
  const reviewedProperty = draft.propertyImages ?? workspace?.data?.property;
  // Reviewed STR drafts include a history map (empty for all-current photos).
  // Older STR reports continue using their original saved gallery.
  const reviewedGallery = Boolean(workspace?.data?.appraisal || workspace?.photoHistory);
  const photoReview = usePhotoWatermarks(loadedSourceKey !== sourceKey ? []
    : reviewedGallery && reviewedProperty
      ? photoPickerOpen ? [] : [reviewedProperty.heroImageUrl, ...reviewedProperty.gallery]
      : workspace?.availablePhotos ?? workspace?.data?.property.gallery ?? []);
  const { reset, getValues } = form;
  const saver = useMemo(() => createProposalDraftSaver({
    readDraft: getValues,
    request: (draft, revision) => proposalFetch<SavedProposalDraft>(`${paths.api}/proposal`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft, revision }),
    }),
    recover: async () => {
      const fresh = await proposalFetch<ProposalWorkspace>(`${paths.api}/proposal`);
      return fresh.draft ? { draft: fresh.draft, revision: fresh.revision } : null;
    },
    onSaving: saving => { setSavingDraft(saving); if (saving) setMessage(""); },
    onError: setSaveError,
    onSaved: (saved, submitted) => {
      const current = structuredClone(getValues());
      const merged = mergeSavedProposalDraft(submitted, current, saved.draft);
      // First update the saved baseline, then restore any edits typed in flight.
      reset(saved.draft);
      if (JSON.stringify(merged) !== JSON.stringify(saved.draft)) reset(merged, { keepDefaultValues: true });
      setWorkspace(previous => previous && ({ ...previous, ...saved }));
    },
  }), [getValues, reset, paths.api]);
  useEffect(() => {
    loaded.current = false;
    return () => saver.dispose();
  }, [saver]);
  useEffect(() => {
    let cancelled = false;
    saver.setSource(null);
    const load = async () => {
      // A refreshed customer must read the revision returned by an earlier save.
      if (saver.pending) await saver.pending;
      if (cancelled) return;
      // Consume a server-provided workspace once. Customer changes and later
      // mounts must fetch current data, including saved drafts and revoked links.
      const initial = prepared.current;
      prepared.current = null;
      if (initial) preparedConsumed.current?.();
      const value = initial?.key === sourceKey ? initial.value : await proposalFetch<ProposalWorkspace>(`${paths.api}/proposal`);
      if (cancelled) return;
      setWorkspace(value);
      setLoadedSourceKey(sourceKey);
      setLoadError(null);
      if (!loaded.current && value.assignment) {
        const initialDraft = applyAssignment(value.draft, value.assignment);
        if (!value.draft && value.revision === 0 && !initialDraft.agentIds.length && value.defaultAgentId &&
          value.availableAgents?.some(agent => agent.id === value.defaultAgentId)) {
          initialDraft.agentIds = [value.defaultAgentId];
        }
        reset(initialDraft);
        loaded.current = true;
      }
      saver.setSource(value.data ? { data: value.data, draft: value.draft, revision: value.revision } : null);
      setMessage("");
    };
    void load().catch(error => { if (!cancelled) setLoadError({ key: sourceKey, message: error.message }); });
    return () => { cancelled = true; };
  }, [reportId, sourceKey, reset, paths.api, saver]);
  const initialSaveStarted = useRef(false);
  useEffect(() => {
    // The appraisal list requires a persisted draft as well as a current document.
    // Only initialise on explicit preparation. Never replace existing edits or a publication.
    if (!saveInitialDraft || initialSaveStarted.current || disabled || loadedSourceKey !== sourceKey ||
      !workspace?.data || !workspace.assignment || workspace.draft || workspace.revision !== 0 ||
      workspace.versions.length || workspace.needsEvidenceReview || !loaded.current) return;
    initialSaveStarted.current = true;
    void saver.saveOnce();
  }, [disabled, loadedSourceKey, saveInitialDraft, saver, sourceKey, workspace]);
  const autosavePaused = busy || sharing || disabled || customising || photoPickerOpen || Boolean(saveError);
  useEffect(() => {
    if (!form.formState.isDirty || autosavePaused || savingDraft || loadedSourceKey !== sourceKey) return;
    const timer = setTimeout(() => { void saver.saveOnce(); }, PROPOSAL_AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [draft, form.formState.isDirty, autosavePaused, savingDraft, loadedSourceKey, sourceKey, saver]);
  async function save(updateDraft?: (current: ProposalDraft) => ProposalDraft) {
    if (!workspace?.data || loadedSourceKey !== sourceKey) return null;
    commits.current += 1;
    setCommitting(true); setMessage("");
    try {
      const revision = await saver.flush(updateDraft);
      if (revision !== null && !reviewAndShare) setMessage("Changes saved.");
      return revision;
    } finally { commits.current -= 1; setCommitting(commits.current > 0); }
  }
  async function savePhotos(propertyImages: ProposalPhotoSelection) {
    const revision = await save(current => ({ ...current, propertyImages }));
    if (revision === null) return false;
    setMessage("Photos saved to this proposal. Preview updated.");
    setPhotoPreviewRevision(current => current + 1);
    setShareTab("share");
    setSection("preview");
    return true;
  }
  function editPhotos() { setPhotoPickerOpen(true); }
  function selectSharingTab(tab: string) {
    // On phones the preview moves below the editor so adding an item never
    // pushes the actions down. Keep the tab list in view across that change.
    if (reviewAndShare && (tab === "documents" || shareTab === "documents") && window.matchMedia?.("(width < 80rem)").matches) {
      jumpToSharing(tab);
    } else {
      setShareTab(tab);
    }
  }
  function jumpToSharing(tab: string) {
    setShareTab(tab);
    // Wait for the selected tab and the preview above it to finish changing size.
    requestAnimationFrame(() => {
      sharingPanel.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
      sharingPanel.current?.scrollIntoView({ block: "start" });
    });
  }
  function previewDocuments() {
    // The agent may have navigated to a different page within the preview.
    if (!documentsPreview.current?.querySelector("[data-current] [data-proposal-resources]")) {
      setDocumentsPreviewRevision(revision => revision + 1);
    }
    requestAnimationFrame(() => {
      const target = documentsPreview.current?.querySelector<HTMLElement>("[data-proposal-resources]") ?? documentsPreview.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "start" });
    });
  }
  async function finishCustomising() {
    if (busy || disabled) return;
    if (form.formState.isDirty && (await save()) === null) return;
    setCustomising(false);
  }
  useImperativeHandle(ref, () => ({ savePendingEdits: async () => (await save()) !== null }));
  const updateWorkspace = (change: Partial<ProposalWorkspace>) => setWorkspace(current => current && ({ ...current, ...change }));
  async function uploadPhotos(files: File[]) {
    if (!workspace?.data || !reviewedGallery) throw new Error("Reopen this proposal before uploading photos.");
    setUploading(true);
    try {
      const result = await uploadProposalPhotos(reportId, files);
      if (!result.urls.length) return result;
      // The library is part of the server's publication fingerprint. Refresh
      // it without resetting pending form edits or accepting a different draft.
      const fresh = await proposalFetch<ProposalWorkspace>(`${paths.api}/proposal`).catch(() => null);
      if (!fresh || result.urls.some(url => !fresh.availablePhotos?.includes(url))) {
        throw new Error("Photos uploaded. Reload to see them in the property library.");
      }
      if (fresh.revision !== workspace.revision || fresh.needsEvidenceReview !== workspace.needsEvidenceReview ||
          JSON.stringify(fresh.data) !== JSON.stringify(workspace.data) ||
          JSON.stringify(fresh.assignment) !== JSON.stringify(workspace.assignment) ||
          JSON.stringify(fresh.availableAgents) !== JSON.stringify(workspace.availableAgents)) {
        throw new Error("Photos uploaded, but the proposal changed. Reload before using them.");
      }
      updateWorkspace({ availablePhotos: fresh.availablePhotos, sourceFingerprint: fresh.sourceFingerprint });
      return result;
    } finally { setUploading(false); }
  }
  // A customer edit changes the publication fingerprint. Do not expose sharing
  // controls for the previous customer while the new workspace is loading.
  if (!workspace?.assignment || !workspace.data || !loaded.current || loadedSourceKey !== sourceKey) return <div role="status" className="p-6">{loadError?.key === sourceKey ? loadError.message : "Loading your proposal…"}</div>;
  const validation = validateProposalDraft(draft, workspace.data);
  const agentIds = draft.agentIds ?? [];
  const agents = workspace.availableAgents ?? [];
  const previewData = withProposalPhotos(withProposalAgents(workspace.data, agentIds, agents), draft.propertyImages);
  const missingAgent = previewData.agents.length !== agentIds.length;
  const photoSelection = { frames: draft.propertyImages?.frames, heroImageUrl: previewData.property.heroImageUrl, gallery: [...new Set([...previewData.property.gallery, previewData.property.heroImageUrl].filter(Boolean))] };
  const flagged = photoSelection.gallery.filter(url => photoReview.marks.has(url) && !photoSelection.frames?.some(frame => frame.imageUrl === url));
  const coverHistory = workspace.photoHistory?.[photoSelection.heroImageUrl];
  const pastPhotos = photoSelection.gallery.some(url => workspace.photoHistory?.[url]);
  const pages = proposalPagesForData(draft.pages, previewData);
  const forecastOmitted = draft.pages.some(page => page.enabled && page.kind === "forecast" && !pages.includes(page));
  const missingYieldValue = !previewData.appraisal && draft.templateId === "editorial-base" && (previewData.property.estimatedValue ?? 0) <= 0;
  const combinedPreview = reviewAndShare && section === "preview";
  const showingDocuments = combinedPreview && shareTab === "documents";
  const documentsPage = showingDocuments ? pages.find(page => page.kind === "next_steps")?.id : undefined;
  const needsNextSteps = needsProposalNextSteps(draft);
  const sharingDisabled = busy || sharing || disabled;
  const included = [
    draft.links.length && `${draft.links.length} ${draft.links.length === 1 ? "link" : "links"}`,
    draft.attachmentIds.length && `${draft.attachmentIds.length} ${draft.attachmentIds.length === 1 ? "PDF" : "PDFs"}`,
  ].filter(Boolean).join(" · ");
  const agentNeedsPage = agentIds.length > 0 && needsNextSteps;
  const nextStepsIndex = draft.pages.findIndex(page => page.kind === "next_steps");
  const sharingDetails = <>
    {customerPanel}
    <ProposalAgentPicker layout="sharing" form={form} selected={agentIds} agents={agents} currentAgentId={workspace.currentAgentId} disabled={sharingDisabled} />
    {agentNeedsPage && <div role="alert" className="mb-2 space-y-2 rounded-xl bg-base-200 p-3 text-sm">
      {nextStepsIndex >= 0 ? <>
        <p>Include the Next steps page so clients can see your agents’ contact details.</p>
        <button type="button" disabled={sharingDisabled} className="du-btn du-btn-sm min-h-11" onClick={() => form.setValue(`pages.${nextStepsIndex}.enabled`, true, { shouldDirty: true })}>Include Next steps</button>
      </> : <p>This template has no Next steps page. Remove the agents to publish.</p>}
    </div>}
    {combinedPreview && <button type="button" disabled={sharingDisabled} className="du-btn du-btn-ghost mt-1 h-auto min-h-11 w-full justify-start gap-2 rounded-xl bg-base-200/60 px-3 py-2.5 text-left text-sm font-medium whitespace-normal" onClick={() => jumpToSharing("documents")}>
      <Paperclip size={17} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{needsNextSteps && !agentNeedsPage ? "Include Next steps to share" : included ? `Manage ${included}` : "Add a contract, PDF or link"}</span>
      <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
    </button>}
  </>;
  const preview = !pages.length ? <p className="p-5">{EMPTY_FORECAST_GUIDANCE}</p> : <MultiPageProposal key={documentsPage ? `${documentsPage}-${documentsPreviewRevision}` : photoPreviewRevision} initialPage={documentsPage ?? (photoPreviewRevision ? draft.pages.find(page => page.kind === "hero" && page.enabled)?.id : undefined)} data={previewData} draft={{ ...draft, pages }} brand={assignmentBrand(workspace.assignment)} previewPdfDownload
    attachments={workspace.attachments.filter(item => draft.attachmentIds.includes(item.id)).map(item => ({ ...item, href: `${paths.api}/proposal/attachments/${item.id}` }))} />;
  const saveNotice = saveError && !photoPickerOpen && !customising && <div role="alert" className="du-alert du-alert-error du-alert-soft flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1">{saveError}</span><button type="button" disabled={busy || disabled} className="du-btn du-btn-sm min-h-11" onClick={() => void save()}>Retry save</button></div>;
  const previewPanel = <div className="mx-auto w-full min-w-0 max-w-5xl overflow-hidden rounded-xl border border-base-300">{validation.draft ? preview : <p className="p-5">{validation.errors.join(" ")}</p>}</div>;
  return <section data-theme="staypack-workspace" className="min-w-0 space-y-5 text-base-content">
    <UnsavedListingGuard dirty={form.formState.isDirty || savingDraft} description="Your latest proposal changes have not finished saving. Stay to save them, or discard them and leave." />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{stage === "proposal" ? "Check your proposal" : "Get link or PDF"}</h2>
      {stage === "proposal" && <div className="flex flex-wrap gap-2">
        {section === "preview" && reviewedGallery && <button type="button" disabled={busy || sharing || disabled || savingDraft}
          className="du-btn du-btn-sm min-h-11" onClick={editPhotos}>
          <Images size={16} aria-hidden="true" />{photoSelection.heroImageUrl ? "Photos" : "Add photos"}
        </button>}
        {!reviewAndShare && <button type="button" className="du-btn du-btn-sm du-btn-primary h-auto min-h-12 w-full whitespace-normal py-3 sm:w-auto" disabled={busy || savingDraft || disabled} onClick={onContinue}>Continue to get link or PDF<ArrowRight size={16} className="shrink-0" aria-hidden="true" /></button>}
        <button type="button" disabled={busy || sharing || disabled || savingDraft} className="du-btn du-btn-sm min-h-11" onClick={() => { setShareTab("share"); setSection(section === "preview" ? "content" : "preview"); }}>{combinedPreview ? <Pencil size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}{reviewAndShare ? (combinedPreview ? "Edit proposal" : "Review & share") : section === "preview" ? "Close preview" : "Preview proposal"}</button>
      </div>}
    </div>
    {(stage === "proposal" || savingDraft) && <p role="status" className="text-sm text-base-content/65">{savingDraft || (form.formState.isDirty && !autosavePaused) ? "Saving…" : saveError ? "Changes not saved" : form.formState.isDirty ? "Unsaved changes." : workspace.draft ? "Saved" : "Changes save automatically."}</p>}
    {workspace.needsEvidenceReview && <div role="status" className="du-alert du-alert-warning du-alert-soft flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1">Review the updated estimate before publishing. Your shared proposal is unchanged.</p>{onReviewEvidence && <button type="button" className="du-btn du-btn-sm min-h-11" disabled={busy || savingDraft || sharing || disabled} onClick={onReviewEvidence}>Review estimate</button>}</div>}
    {stage === "proposal" && message && !form.formState.isDirty && <p role="status" className="text-sm">{message}</p>}
    {!combinedPreview && saveNotice}
    {combinedPreview && !showingDocuments && <div className="flex flex-wrap gap-2 xl:hidden">
      <button type="button" className="du-btn du-btn-sm min-h-11 flex-auto px-2" disabled={sharingDisabled} onClick={() => jumpToSharing("share")}><span>Share <span className="max-[360px]:sr-only">proposal</span></span><ArrowDown size={15} aria-hidden="true" /></button>
      <button type="button" className="du-btn du-btn-sm min-h-11 flex-auto px-2" disabled={sharingDisabled} onClick={() => jumpToSharing("documents")}>Links &amp; documents<ArrowDown size={15} aria-hidden="true" /></button>
    </div>}
    {reviewedGallery && (combinedPreview || !previewData.appraisal) && !showingDocuments && (pastPhotos || !photoSelection.heroImageUrl) && (
      <p className="text-sm text-base-content/80">
        {!photoSelection.heroImageUrl ? "No cover selected. Add photos to personalise the proposal."
          : (coverHistory?.date ? "Cover from " + photoDate(coverHistory.date) + ". " : "") + "Check historical photos before sharing."}
      </p>
    )}
    {photoPickerOpen && <ProposalPhotoPicker open review={photoReview} onOpenChange={setPhotoPickerOpen}
      availablePhotos={workspace.availablePhotos ?? photoSelection.gallery} photoHistory={workspace.photoHistory}
      value={photoSelection} onSave={savePhotos} coverFirst={reviewedGallery} onUpload={reviewedGallery ? uploadPhotos : undefined}
      error={saveError} coverPageIncluded={draft.pages.some(page => page.kind === "hero" && page.enabled)}
      disabled={busy || sharing || savingDraft || disabled} />}
    {flagged.length > 0 && <div className="du-alert du-alert-warning flex flex-wrap items-center gap-3">
      <p className="min-w-40 flex-1">Possible watermark on {flagged.length} selected {flagged.length === 1 ? "photo" : "photos"}. Check the images before sharing.</p>
      <button type="button" className="du-btn du-btn-sm min-h-11" disabled={busy || sharing || disabled} onClick={editPhotos}>Review photos</button>
    </div>}
    {stage === "proposal" && section !== "preview" && <>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <ProposalCoverSummary data={previewData} availableCount={workspace.availablePhotos?.length} selection={photoSelection} onEditPhotos={editPhotos} disabled={busy || disabled} />
        <div className="min-w-0 space-y-3">
          <details className="du-collapse du-collapse-arrow border border-base-300">
            <summary className="du-collapse-title font-medium">Proposal agents ({draft.agentIds?.length ?? 0})</summary>
            <div className="du-collapse-content"><ProposalAgentPicker form={form} selected={agentIds} agents={agents} currentAgentId={workspace.currentAgentId} disabled={busy || disabled} /></div>
          </details>
          <details open={needsNextSteps || undefined} className="du-collapse du-collapse-arrow border border-base-300">
            <summary className="du-collapse-title font-medium">Documents and links ({draft.attachmentIds.length + draft.links.length})</summary>
            <div className="du-collapse-content"><ProposalDocumentsEditor form={form} draft={draft} reportId={reportId} workspace={workspace} onWorkspaceChange={updateWorkspace} disabled={busy || disabled} onBusyChange={setUploading} /></div>
          </details>
        </div>
      </div>
      {(forecastOmitted || missingYieldValue) && <div className="space-y-1 text-sm text-base-content/70">
        {forecastOmitted && <p>The yearly forecast is hidden until monthly revenue or occupancy data is available.</p>}
        {missingYieldValue && <p>Add an estimated property value under Confirm property to include gross yield.</p>}
      </div>}
      <Dialog open={customising} onOpenChange={(open, details) => { if (!open && (busy || disabled)) { details.cancel(); return; } setCustomising(open); }}>
        <DialogTrigger render={<button type="button" disabled={busy || disabled} className="du-btn du-btn-sm min-h-11" />}><LayoutList size={16} aria-hidden="true" />Edit pages<span className="du-badge du-badge-sm">Optional</span></DialogTrigger>
        <DialogContent data-theme="staypack-workspace" showCloseButton={false} className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl bg-base-100 p-0 text-base-content sm:max-w-3xl">
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-base-300 p-5 sm:px-6">
            <div><DialogTitle className="text-lg font-semibold">Edit pages</DialogTitle><DialogDescription className="mt-2 text-sm text-base-content/65">Choose pages and their order.</DialogDescription></div>
            <button type="button" aria-label="Close pages" disabled={busy || disabled} onClick={() => setCustomising(false)} className="du-btn du-btn-sm du-btn-ghost du-btn-square min-h-11 min-w-11"><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="min-h-0 overflow-y-auto p-5 sm:p-6">
            <fieldset disabled={busy || disabled} className="min-w-0">
              <ProposalPagesEditor form={form} draft={draft} contentEditable={false} disabled={busy || disabled} />
            </fieldset>
          </div>
          <div className="shrink-0 space-y-3 border-t border-base-300 bg-base-200/35 p-4 sm:px-6">
            {saveError && <p role="alert" className="du-alert du-alert-error du-alert-soft">{saveError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="text-sm text-base-content/65">{busy ? "Please wait…" : form.formState.isDirty ? "Unsaved changes." : "No unsaved changes."}</p>
              <button type="button" disabled={busy || disabled} onClick={() => void finishCustomising()} className="du-btn du-btn-sm du-btn-primary min-h-11">{form.formState.isDirty ? "Save changes" : "Done"}</button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>}
    {stage === "proposal" && !reviewAndShare && section === "preview" && previewPanel}
    {stage === "proposal" && !combinedPreview ? <p className="text-sm text-base-content/65">Changes save automatically. Nothing is published or sent.</p> :
      <div className={combinedPreview ? "grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]" : "min-w-0"}>
      {combinedPreview && !showingDocuments && previewPanel}
      <div ref={sharingPanel} className="@container/sharing min-w-0 scroll-mt-20 space-y-4">
        {combinedPreview && saveNotice}
        <AppraisalStepTabs label="Sharing and activity" value={shareTab} onValueChange={selectSharingTab} disabled={sharingDisabled} compact={combinedPreview} tabs={combinedPreview ? [
          { value: "share", label: <span>Share <span className="@max-[23rem]/sharing:sr-only">proposal</span></span> },
          { value: "documents", label: "Links & documents" },
          { value: "activity", label: <span className="@max-[23rem]/sharing:capitalize"><span className="@max-[23rem]/sharing:sr-only">Client</span> activity</span> },
        ] : [{ value: "share", label: "Share proposal" }, { value: "activity", label: "Client activity" }]}>
          <AppraisalStepPanel value="share">
            <ProposalSharePanel reportId={reportId} workspace={workspace} customerPanel={sharingDetails} onSave={save} onWorkspaceChange={updateWorkspace} hasUnsavedChanges={form.formState.isDirty} valid={Boolean(validation.draft) && pages.length > 0 && !disabled && !workspace.needsEvidenceReview && !missingAgent && !agentNeedsPage && !(combinedPreview && needsNextSteps)} disabled={disabled || busy || savingDraft} onBusyChange={setSharing} onPreviewDraft={combinedPreview ? undefined : () => setSection(section === "preview" ? "content" : "preview")} previewingDraft={section === "preview"} draftPreview={!combinedPreview && section === "preview" ? previewPanel : undefined} />
          </AppraisalStepPanel>
          {combinedPreview && <AppraisalStepPanel value="documents" keepMounted={false}>
            <ProposalDocumentsEditor layout="sharing" onPreview={included && documentsPage && validation.draft ? previewDocuments : undefined} form={form} draft={draft} reportId={reportId} workspace={workspace} onWorkspaceChange={updateWorkspace} disabled={sharingDisabled} onBusyChange={setUploading} />
            <div className="flex flex-wrap items-center gap-3">
              <p role="status" className="min-w-36 flex-1 text-xs leading-relaxed text-base-content/75">{saveError ? "Changes not saved" : savingDraft || form.formState.isDirty ? "Saving…" : currentProposalPublication(workspace) ? "Publish changes to update the shared proposal." : "Your changes stay private until you publish."}</p>
              <button type="button" className="du-btn du-btn-sm min-h-11" disabled={sharingDisabled} onClick={() => jumpToSharing("share")}>Back to sharing<ArrowRight size={16} aria-hidden="true" /></button>
            </div>
          </AppraisalStepPanel>}
          <AppraisalStepPanel value="activity" keepMounted={false}>
            <ProposalActivity reportId={reportId} hasLiveLink={Boolean(currentProposalPublication(workspace))} onShare={() => setShareTab("share")} refreshKey={workspace.versions.map(item => `${item.id}:${item.revoked_at ?? "active"}`).join()} />
          </AppraisalStepPanel>
        </AppraisalStepTabs>
      </div>
      {showingDocuments && <div ref={documentsPreview} tabIndex={-1} className="min-w-0 scroll-mt-20 space-y-3 xl:col-start-1 xl:row-start-1">
        {previewPanel}
        {included && documentsPage && <button type="button" className="du-btn du-btn-sm min-h-11 w-full xl:hidden" disabled={sharingDisabled} onClick={() => jumpToSharing("documents")}><ArrowUp size={16} aria-hidden="true" />Back to links &amp; documents</button>}
      </div>}
    </div>}
  </section>;
});
