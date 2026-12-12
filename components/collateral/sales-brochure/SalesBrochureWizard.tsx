"use client";

import { SocialShortcut } from "@/components/social/SocialShortcut";
import { CreateAnother } from "@/components/properties/PropertyContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  GeneratedBrochureCopyEditor,
  type BrochureCopyEditorHandle,
} from "@/components/collateral/sales-brochure/GeneratedBrochureCopyEditor";
import { SalesBrochureTemplateStep } from "@/components/collateral/sales-brochure/SalesBrochureTemplateStep";
import { BrochureDeliveryStep } from "@/components/collateral/sales-brochure/BrochureDeliveryStep";
import { BrochureGenerationStatus } from "@/components/collateral/sales-brochure/BrochureGenerationStatus";
import {
  isBrochureDocument,
  resolveBrochurePrice,
} from "@/lib/collateral/templates/types";
import type { TemplatesResponse } from "@/components/templates/useAvailableTemplates";
import type {
  Agency,
  AgentProfile,
  CollateralItem,
  Listing,
} from "@/lib/types";

const steps = [
  { id: "template", label: "Design" },
  { id: "copy", label: "Edit brochure" },
  { id: "preview", label: "Download & share" },
];

export function SalesBrochureWizard({
  initialListing,
  initialCollateral,
  agency,
  collateralType = "sales_brochure",
  initialAgencyAgents,
  availableTemplates,
}: {
  initialListing: Listing;
  initialCollateral: CollateralItem;
  agency: Agency;
  collateralType?: "sales_brochure" | "rental_brochure";
  initialAgencyAgents?: AgentProfile[];
  availableTemplates?: TemplatesResponse;
}) {
  const [collateral, setCollateral] = useState(initialCollateral);
  const [agencyAgents, setAgencyAgents] = useState<AgentProfile[]>(
    initialAgencyAgents ?? [],
  );
  const [step, setStep] = useState(
    initialCollateral.document_json &&
      isBrochureDocument(initialCollateral.document_json) &&
      resolveBrochurePrice(initialCollateral.document_json).trim()
      ? "preview"
      : "template",
  );
  const [priceDraft, setPriceDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const copyEditorRef = useRef<BrochureCopyEditorHandle>(null);
  const navigationPending = useRef(false);
  const listing = initialListing;
  useEffect(() => {
    if (initialAgencyAgents) return;
    let cancelled = false;
    fetch("/api/agents")
      .then((response) => response.json())
      .then((payload) => {
        if (!cancelled) setAgencyAgents(payload.agents ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialAgencyAgents]);
  const agentProfile = useMemo(
    () =>
      listing.agent_profile_id != null
        ? (agencyAgents.find(
            (agent) => agent.id === listing.agent_profile_id,
          ) ?? null)
        : (agencyAgents.find((agent) => agent.is_default) ??
          agencyAgents[0] ??
          null),
    [agencyAgents, listing.agent_profile_id],
  );
  const document =
    collateral.document_json && isBrochureDocument(collateral.document_json)
      ? collateral.document_json
      : null;

  async function handleStepChange(next: string) {
    if (next === step || busy || navigationPending.current) return;
    navigationPending.current = true;
    try {
      if (
        step === "copy" &&
        copyEditorRef.current &&
        !(await copyEditorRef.current.savePendingEdits())
      )
        return;
      setStep(next);
    } finally {
      navigationPending.current = false;
    }
  }

  async function handleDesignSelected(next: CollateralItem, priceValue: string) {
    setPriceDraft(priceValue);
    setCollateral(next);
    setStep("copy");
    setGenerationError(null);
    if (next.document_json && isBrochureDocument(next.document_json)) return;
    setGenerating(true);
    setBusy(true);
    try {
      const response = await fetch(`/api/collateral/${next.id}/generate-copy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price_value: priceValue }),
      });
      const payload = await response.json();
      if (
        !response.ok ||
        !payload.collateral?.document_json ||
        !isBrochureDocument(payload.collateral.document_json)
      )
        throw new Error(
          payload.error ?? "Unable to write your brochure. Try again below.",
        );
      setCollateral(payload.collateral);
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : "Unable to write your brochure. Try again below.",
      );
      setStep("template");
    } finally {
      setGenerating(false);
      setBusy(false);
    }
  }

  return (
    <div data-theme="staypack-workspace" className="space-y-5">
      <Tabs
        value={step}
        onValueChange={(next) => void handleStepChange(next)}
        className="gap-4"
      >
        <TabsList className="grid w-full grid-cols-3 gap-1 p-1 group-data-horizontal/tabs:h-auto">
          {steps.map((item, index) => (
            <TabsTrigger
              key={item.id}
              value={item.id}
              disabled={
                busy ||
                (item.id === "copy" && !document) ||
                (item.id === "preview" && !document)
              }
              className="h-auto min-h-12 whitespace-normal px-2 py-2 text-xs sm:text-sm"
            >
              <span
                aria-hidden="true"
                className="hidden size-6 shrink-0 items-center justify-center rounded-full border text-xs sm:flex"
              >
                {index + 1}
              </span>
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="template">
          {generationError ? (
            <p role="alert" className="du-alert du-alert-error du-alert-soft mb-4">
              {generationError} Your design and price are kept below. Try again
              when you’re ready.
            </p>
          ) : null}
          <SalesBrochureTemplateStep
            agency={agency}
            listing={listing}
            collateral={collateral}
            collateralType={collateralType}
            agencyAgents={agencyAgents}
            availableTemplates={availableTemplates}
            initialPriceValue={document ? undefined : priceDraft}
            onBusyChange={setBusy}
            onContinue={(next, priceValue) => void handleDesignSelected(next, priceValue)}
          />
        </TabsContent>
        <TabsContent value="copy" className="space-y-4">
          {generationError ? (
            <p role="alert" className="du-alert du-alert-error du-alert-soft">
              {generationError}
            </p>
          ) : null}
          {generating ? (
            <BrochureGenerationStatus />
          ) : (
            <GeneratedBrochureCopyEditor
              ref={copyEditorRef}
              agency={agency}
              listing={listing}
              collateral={collateral}
              agencyAgents={agencyAgents}
              agentProfile={agentProfile}
              onBusyChange={setBusy}
              onCollateralChange={(next) => {
                setCollateral(next);
                setGenerationError(null);
              }}
              onContinueToPreview={() => setStep("preview")}
            />
          )}
        </TabsContent>
        <TabsContent value="preview">
          {document ? (
            <BrochureDeliveryStep
              collateral={collateral}
              document={document}
              onCollateralChange={setCollateral}
              onEdit={() => setStep("copy")}
              onBusyChange={setBusy}
            />
          ) : null}
        </TabsContent>
      </Tabs>
      {step === "preview" && !busy && <div className="space-y-4"><SocialShortcut listingId={listing.id} /><CreateAnother listingId={listing.id} /></div>}
    </div>
  );
}
