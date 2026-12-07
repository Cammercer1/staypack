"use client";

import { useState, useSyncExternalStore } from "react";
import { ContactRound, SlidersHorizontal } from "lucide-react";
import { AppraisalStepPanel, AppraisalStepTabs } from "@/components/appraisals/AppraisalStepTabs";
import { UnsavedListingGuard } from "@/components/listings/UnsavedListingGuard";
import type { Agency } from "@/lib/types";
import { AgencyProfileForm } from "./AgencyProfileForm";
import { StrManagementPresetsForm } from "./StrManagementPresetsForm";
import type { SettingsEditState } from "./SettingsFormFooter";

function subscribeToSection(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}
const profile = () => "profile";
const currentSection = () => window.location.hash === "#str-management-presets" ? "defaults" : "profile";
function selectSection(value: string) {
  if (currentSection() === value) return;
  const url = new URL(window.location.href);
  url.hash = value === "defaults" ? "str-management-presets" : "agency-profile";
  window.history.pushState(null, "", url);
  window.dispatchEvent(new Event("hashchange"));
}

export function AgencySettingsWorkspace({ agency }: { agency: Agency }) {
  const section = useSyncExternalStore(subscribeToSection, currentSection, profile);
  const [profileState, setProfileState] = useState<SettingsEditState>("clean");
  const [presetState, setPresetState] = useState<SettingsEditState>("clean");
  const busy = profileState === "saving" || presetState === "saving";
  const tabs = [
    { value: "profile", text: "Agency profile", Icon: ContactRound, state: profileState },
    { value: "defaults", text: "Estimate defaults", Icon: SlidersHorizontal, state: presetState },
  ].map(({ value, text, Icon, state }) => ({
    value,
    label: <span className={value === section ? "inline-flex items-center gap-2" : "inline-flex items-center gap-2 text-muted-foreground"}><Icon aria-hidden="true" className="hidden size-4 min-[380px]:block" />{text}
      {state === "dirty" && <span className="size-1.5 shrink-0 rounded-full bg-primary"><span className="sr-only">, unsaved changes</span></span>}
    </span>,
  }));
  return (
    <div data-theme="staypack-workspace" className="min-w-0 space-y-6 bg-transparent text-base-content">
      <header className="space-y-2">
        <h1 className="font-display text-4xl leading-tight tracking-tight sm:text-5xl">Agency settings</h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">Manage your public profile and the starting assumptions for new STR reports.</p>
      </header>
      <AppraisalStepTabs label="Agency settings sections" value={section} tabs={tabs} disabled={busy} onValueChange={selectSection}>
        <AppraisalStepPanel value="profile"><AgencyProfileForm agency={agency} onStateChange={setProfileState} /></AppraisalStepPanel>
        <AppraisalStepPanel value="defaults"><StrManagementPresetsForm presets={agency.str_management_presets} country={agency.country_code} onStateChange={setPresetState} /></AppraisalStepPanel>
      </AppraisalStepTabs>
      <UnsavedListingGuard dirty={profileState === "dirty" || presetState === "dirty"} busy={busy} description="You have unsaved agency settings. Stay here to finish editing or discard your changes and leave." />
    </div>
  );
}
