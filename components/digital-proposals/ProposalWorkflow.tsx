"use client";
import { useAppraisalRoutes } from "@/components/appraisals/AppraisalRoutes";
import { AppraisalStepPanel, AppraisalStepTabs } from "@/components/appraisals/AppraisalStepTabs";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ArrowDown, ArrowRight, Eye, LayoutList, Pencil, X } from "lucide-react";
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
  onReviewEvidence?: () => void;
  onContinue?: () => void; onBusyChange?: (busy: boolean) => void;
}>(function ProposalWorkflow({ reportId, stage, disabled, refreshKey, initialWorkspace, onInitialWorkspaceUsed, customerPanel, reviewAndShare = false, onContinue, onReviewEvidence, onBusyChange }, ref) {
  const paths = useAppraisalRoutes(reportId);
  const [workspace, setWorkspace] = useState<ProposalWorkspace | null>(null);
  const sourceKey = `${reportId}:${refreshKey ?? ""}`;
  const prepared = useRef(initialWorkspace ? { key: sourceKey, value: initialWorkspace } : null);
  const preparedConsumed = useRef(onInitialWorkspaceUsed);
  const [loadedSourceKey, setLoadedSourceKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null);
  const [section, setSection] = useState<"content" | "preview">(reviewAndShare ? "preview" : "content");
  const sharingPanel = useRef<HTMLDivElement>(null);
  const [shareTab, setShareTab] = useState("share");
  const [customising, setCustomising] = useState(false);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const photoReview = usePhotoWatermarks(loadedSourceKey === sourceKey
    ? workspace?.availablePhotos ?? workspace?.data?.property.gallery ?? [] : []);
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
      if (!loaded.current && value.assignment) { reset(applyAssignment(value.draft, value.assignment)); loaded.current = true; }
      saver.setSource(value.data ? { data: value.data, draft: value.draft, revision: value.revision } : null);
      setMessage("");
    };
    void load().catch(error => { if (!cancelled) setLoadError({ key: sourceKey, message: error.message }); });
    return () => { cancelled = true; };
  }, [reportId, sourceKey, reset, paths.api, saver]);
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
      if (revision !== null) setMessage("Changes saved.");
      return revision;
    } finally { commits.current -= 1; setCommitting(commits.current > 0); }
  }
  async function savePhotos(propertyImages: ProposalPhotoSelection) {
    const revision = await save(current => ({ ...current, propertyImages }));
    if (revision === null) return false;
    setMessage("Photos saved to this proposal. Preview updated.");
    setPhotoPreviewRevision(current => current + 1);
    setSection("preview");
    return true;
  }
  function editPhotos() { setPhotoPickerOpen(true); }
  async function finishCustomising() {
    if (busy || disabled) return;
    if (form.formState.isDirty && (await save()) === null) return;
    setCustomising(false);
  }
  useImperativeHandle(ref, () => ({ savePendingEdits: async () => (await save()) !== null }));
  const updateWorkspace = (change: Partial<ProposalWorkspace>) => setWorkspace(current => current && ({ ...current, ...change }));
  // A customer edit changes the publication fingerprint. Do not expose sharing
  // controls for the previous customer while the new workspace is loading.
  if (!workspace?.assignment || !workspace.data || !loaded.current || loadedSourceKey !== sourceKey) return <div role="status" className="p-6">{loadError?.key === sourceKey ? loadError.message : "Loading your proposal…"}</div>;
  const validation = validateProposalDraft(draft, workspace.data);
  const previewData = withProposalPhotos(withProposalAgents(workspace.data, draft.agentIds ?? [], workspace.availableAgents ?? []), draft.propertyImages);
  const photoSelection = { frames: draft.propertyImages?.frames, heroImageUrl: previewData.property.heroImageUrl, gallery: [...new Set([...previewData.property.gallery, previewData.property.heroImageUrl].filter(Boolean))] };
  const flagged = photoSelection.gallery.filter(url => photoReview.marks.has(url) && !photoSelection.frames?.some(frame => frame.imageUrl === url));
  const pages = proposalPagesForData(draft.pages, previewData);
  const forecastOmitted = draft.pages.some(page => page.enabled && page.kind === "forecast" && !pages.includes(page));
  const missingYieldValue = !previewData.appraisal && draft.templateId === "editorial-base" && (previewData.property.estimatedValue ?? 0) <= 0;
  const preview = !pages.length ? <p className="p-5">{EMPTY_FORECAST_GUIDANCE}</p> : <MultiPageProposal key={photoPreviewRevision} initialPage={photoPreviewRevision ? draft.pages.find(page => page.kind === "hero" && page.enabled)?.id : undefined} data={previewData} draft={{ ...draft, pages }} brand={assignmentBrand(workspace.assignment)} previewPdfDownload
    attachments={workspace.attachments.filter(item => draft.attachmentIds.includes(item.id)).map(item => ({ ...item, href: `${paths.api}/proposal/attachments/${item.id}` }))} />;
  const combinedPreview = reviewAndShare && section === "preview";
  const previewPanel = <div className="mx-auto w-full min-w-0 max-w-5xl overflow-hidden rounded-xl border border-base-300">{validation.draft ? preview : <p className="p-5">{validation.errors.join(" ")}</p>}</div>;
  return <section data-theme="staypack-workspace" className="min-w-0 space-y-5 text-base-content">
    <UnsavedListingGuard dirty={form.formState.isDirty || savingDraft} description="Your latest proposal changes have not finished saving. Stay to save them, or discard them and leave." />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{stage === "proposal" ? "Check your proposal" : "Get link or PDF"}</h2>
      {stage === "proposal" && <div className="flex flex-wrap gap-2">
        {combinedPreview && <button type="button" className="du-btn du-btn-sm min-h-11 xl:hidden" disabled={disabled || busy || sharing} onClick={() => {
          setShareTab("share");
          sharingPanel.current?.focus({ preventScroll: true });
          sharingPanel.current?.scrollIntoView({ block: "start" });
        }}>Link &amp; PDF<ArrowDown size={16} aria-hidden="true" /></button>}
        {!reviewAndShare && <button type="button" className="du-btn du-btn-sm du-btn-primary h-auto min-h-12 w-full whitespace-normal py-3 sm:w-auto" disabled={busy || savingDraft || disabled} onClick={onContinue}>Continue to get link or PDF<ArrowRight size={16} className="shrink-0" aria-hidden="true" /></button>}
        <button type="button" disabled={busy || sharing || disabled || savingDraft} className="du-btn du-btn-sm min-h-11" onClick={() => setSection(section === "preview" ? "content" : "preview")}>{combinedPreview ? <Pencil size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}{reviewAndShare ? (combinedPreview ? "Edit proposal" : "Review & share") : section === "preview" ? "Close preview" : "Preview proposal"}</button>
      </div>}
    </div>
    {(stage === "proposal" || savingDraft) && <p role="status" className="text-sm text-base-content/65">{savingDraft || (form.formState.isDirty && !autosavePaused) ? "Saving…" : saveError ? "Changes not saved" : form.formState.isDirty ? "Unsaved changes." : workspace.draft ? "Saved" : "Changes save automatically."}</p>}
    {workspace.needsEvidenceReview && <div role="status" className="du-alert du-alert-warning du-alert-soft flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1">Review the updated estimate before publishing. Your shared proposal is unchanged.</p>{onReviewEvidence && <button type="button" className="du-btn du-btn-sm min-h-11" disabled={busy || savingDraft || sharing || disabled} onClick={onReviewEvidence}>Review estimate</button>}</div>}
    {stage === "proposal" && message && !form.formState.isDirty && <p role="status" className="text-sm">{message}</p>}
    {saveError && !photoPickerOpen && !customising && <div role="alert" className="du-alert du-alert-error du-alert-soft flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1">{saveError}</span><button type="button" disabled={busy || disabled} className="du-btn du-btn-sm min-h-11" onClick={() => void save()}>Retry save</button></div>}
    {photoPickerOpen && <ProposalPhotoPicker open review={photoReview} onOpenChange={setPhotoPickerOpen} availablePhotos={workspace.availablePhotos ?? photoSelection.gallery} value={photoSelection} onSave={savePhotos} error={saveError} coverPageIncluded={draft.pages.some(page => page.kind === "hero" && page.enabled)} disabled={busy || sharing || disabled} />}
    {flagged.length > 0 && <div className="du-alert du-alert-warning du-alert-soft flex flex-wrap items-center gap-3">
      <p className="min-w-40 flex-1">Possible watermark on {flagged.length} selected {flagged.length === 1 ? "photo" : "photos"}. Check the images before sharing.</p>
      <button type="button" className="du-btn du-btn-sm min-h-11" disabled={busy || sharing || disabled} onClick={editPhotos}>Review photos</button>
    </div>}
    {stage === "proposal" && section !== "preview" && <>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <ProposalCoverSummary data={previewData} selection={photoSelection} onEditPhotos={editPhotos} disabled={busy || disabled} />
        <div className="min-w-0 space-y-3">
          <details className="du-collapse du-collapse-arrow border border-base-300">
            <summary className="du-collapse-title font-medium">Proposal agents ({draft.agentIds?.length ?? 0})</summary>
            <div className="du-collapse-content"><ProposalAgentPicker form={form} selected={draft.agentIds ?? []} agents={workspace.availableAgents ?? []} disabled={busy || disabled} /></div>
          </details>
          <details open={needsProposalNextSteps(draft) || undefined} className="du-collapse du-collapse-arrow border border-base-300">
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
      {combinedPreview && previewPanel}
      <div ref={sharingPanel} tabIndex={combinedPreview ? -1 : undefined} className="min-w-0 scroll-mt-20">
      <AppraisalStepTabs label="Sharing and activity" value={shareTab} onValueChange={setShareTab} disabled={busy || sharing || disabled} tabs={[{ value: "share", label: "Share proposal" }, { value: "activity", label: "Client activity" }]}>
      <AppraisalStepPanel value="share">
        <ProposalSharePanel reportId={reportId} workspace={workspace} customerPanel={customerPanel} onSave={save} onWorkspaceChange={updateWorkspace} hasUnsavedChanges={form.formState.isDirty} valid={Boolean(validation.draft) && pages.length > 0 && !disabled && !workspace.needsEvidenceReview} disabled={disabled || busy || savingDraft} onBusyChange={setSharing} onPreviewDraft={combinedPreview ? undefined : () => setSection(section === "preview" ? "content" : "preview")} previewingDraft={section === "preview"} draftPreview={!combinedPreview && section === "preview" ? previewPanel : undefined} />
      </AppraisalStepPanel>
      <AppraisalStepPanel value="activity" keepMounted={false}>
        <ProposalActivity reportId={reportId} hasLiveLink={Boolean(currentProposalPublication(workspace))} onShare={() => setShareTab("share")} refreshKey={workspace.versions.map(item => `${item.id}:${item.revoked_at ?? "active"}`).join()} />
      </AppraisalStepPanel>
    </AppraisalStepTabs>
      </div>
    </div>}
  </section>;
});
