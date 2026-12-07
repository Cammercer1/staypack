"use client";

import { useEffect, useState, type BaseSyntheticEvent } from "react";
import { ArrowRight, ChevronDown, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { DEFAULT_STR_MANAGEMENT_ASSUMPTIONS, strManagementPresetsSchema } from "@/lib/reports/strEstimateAdjustments";
import { marketForCountry } from "@/lib/property-market";
import { formatCurrency } from "@/lib/reports/formatters";
import { jsonRequest, reportRequest } from "@/lib/reports/reportRequests";
import type { StrManagementAssumptions, StrManagementPreset } from "@/lib/types";
import { UnsavedListingGuard } from "@/components/listings/UnsavedListingGuard";
import { SettingsFormFooter, type SettingsEditState } from "./SettingsFormFooter";

type PresetFields = {
  id: string;
  name: string;
  mode: "uplift" | "relative" | "absolute";
  upliftPercent: number;
  isDefault: boolean;
  adrPercent: number;
  occupancyPoints: number;
  nightlyRate: number;
  occupancyRate: number;
  assumptions: StrManagementAssumptions;
};

function formPreset(preset: StrManagementPreset): PresetFields {
  return {
    ...preset, mode: preset.mode ?? "absolute", isDefault: preset.isDefault ?? false,
    upliftPercent: preset.mode === "uplift" ? preset.upliftPercent : 0,
    adrPercent: preset.mode === "relative" ? preset.adrPercent : 0,
    occupancyPoints: preset.mode === "relative" ? preset.occupancyPoints : 0,
    nightlyRate: preset.mode !== "relative" && preset.mode !== "uplift" ? preset.nightlyRate : 0,
    occupancyRate: preset.mode !== "relative" && preset.mode !== "uplift" ? preset.occupancyRate : 0,
  };
}

function toPayload(preset: PresetFields) {
  const common = { id: preset.id, name: preset.name, assumptions: preset.assumptions };
  if (preset.mode === "uplift") return { ...common, mode: preset.mode, isDefault: preset.isDefault, upliftPercent: preset.upliftPercent };
  if (preset.mode === "relative") return { ...common, mode: preset.mode, isDefault: preset.isDefault, adrPercent: preset.adrPercent, occupancyPoints: preset.occupancyPoints };
  return { ...common, mode: preset.mode, nightlyRate: preset.nightlyRate, occupancyRate: preset.occupancyRate };
}

function describePreset(preset: PresetFields, currency: "AUD" | "USD") {
  if (preset.mode === "absolute") {
    return Number.isFinite(preset.nightlyRate) && Number.isFinite(preset.occupancyRate)
      ? `${formatCurrency(preset.nightlyRate, currency, 2)} per night · ${preset.occupancyRate}% occupancy`
      : "Fixed nightly rate and occupancy";
  }
  if (preset.mode === "relative") {
    if (!Number.isFinite(preset.adrPercent) || !Number.isFinite(preset.occupancyPoints)) return "Rate and occupancy adjustments";
    return `${preset.adrPercent > 0 ? "+" : ""}${preset.adrPercent}% nightly rate · ${preset.occupancyPoints > 0 ? "+" : ""}${preset.occupancyPoints} occupancy points`;
  }
  return Number.isFinite(preset.upliftPercent) ? `${preset.upliftPercent > 0 ? "+" : ""}${preset.upliftPercent}% management uplift` : "Management uplift";
}

const input = "du-input scroll-mt-20 scroll-mb-32 font-normal mt-1.5 min-h-11 w-full min-w-0 rounded-lg border-base-content/45 text-base aria-invalid:border-error sm:text-sm";
const select = "du-select scroll-mt-20 scroll-mb-32 font-normal mt-1.5 min-h-11 w-full min-w-0 rounded-lg border-base-content/45 text-base sm:text-sm";
const label = "block min-w-0 text-sm font-semibold";
const pair = "grid gap-4 sm:grid-cols-2";
type NumericField = "upliftPercent" | "adrPercent" | "occupancyPoints" | "nightlyRate" | "occupancyRate" | "assumptions.unavailableNights";

export function StrManagementPresetsForm({ presets = [], country, onStateChange }: {
  presets?: StrManagementPreset[] | null;
  country?: string | null;
  onStateChange?: (state: SettingsEditState) => void;
}) {
  const { register, control, handleSubmit, reset, setValue, formState: { isDirty } } = useForm<{ presets: PresetFields[] }>({
    defaultValues: { presets: (presets ?? []).map(formPreset) },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "presets", keyName: "formKey" });
  const values = useWatch({ control, name: "presets" });
  const { currency } = marketForCountry(country);
  const automatic = values.find(preset => preset.isDefault);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ name: string; message: string } | null>(null);
  const [newId, setNewId] = useState<string>();
  const state: SettingsEditState = busy ? "saving" : isDirty ? "dirty" : "clean";
  useEffect(() => { onStateChange?.(state); }, [onStateChange, state]);

  function clearFeedback() {
    setSaved(false);
    setError(null);
    setFieldError(null);
  }
  function addPreset(mode: "uplift" | "absolute") {
    clearFeedback();
    const id = crypto.randomUUID();
    setNewId(id);
    append({
      id, name: mode === "uplift" ? "Company management uplift" : "",
      mode, isDefault: mode === "uplift" && !values.some(preset => preset.isDefault),
      upliftPercent: 0, adrPercent: 0, occupancyPoints: 0, nightlyRate: 0, occupancyRate: 0,
      assumptions: { ...DEFAULT_STR_MANAGEMENT_ASSUMPTIONS },
    }, { focusName: `presets.${fields.length}.name` });
  }
  async function save(data: { presets: PresetFields[] }, event?: BaseSyntheticEvent) {
    clearFeedback();
    const parsed = strManagementPresetsSchema.safeParse(data.presets.map(toPayload));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const form = event?.target instanceof HTMLFormElement ? event.target : null;
      const path = issue.code === "custom" && issue.path.length === 1
        ? [...issue.path, "assumptions", "unavailableNights"] : issue.path;
      const target = form?.elements.namedItem(["presets", ...path].join(".")) ??
        form?.querySelector("input:invalid, textarea:invalid, select:invalid");
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        const message = target.name.endsWith(".name") && !target.value.trim() ? "Enter a name for this preset."
          : target.validationMessage || issue.message;
        setFieldError({ name: target.name, message });
        for (let el = target.closest("details"); el; el = el.parentElement?.closest("details") ?? null) el.open = true;
        target.focus();
      } else setError(issue.message);
      return;
    }
    setBusy(true);
    try {
      const response = await reportRequest<{ presets: StrManagementPreset[] }>("/api/agencies/str-presets", jsonRequest({ presets: parsed.data }, "PATCH"));
      reset({ presets: response.presets.map(formPreset) });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save defaults. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function attributes(name: string) {
    return { "aria-invalid": fieldError?.name === name, "aria-describedby": fieldError?.name === name ? "preset-field-error" : undefined };
  }
  function message(name: string) {
    return fieldError?.name === name && <span id="preset-field-error" role="alert" className="mt-1.5 block text-sm font-normal text-error">{fieldError.message}</span>;
  }
  function numberField(index: number, key: NumericField, title: string, min: number, max: number, step: number) {
    const path = `presets.${index}.${key}` as const;
    return <label className={label}>{title}
      <input type="number" required min={min} max={max} step={step} className={input} aria-label={title}
        {...register(path, { valueAsNumber: true })} {...attributes(path)} />
      {message(path)}
    </label>;
  }

  return (
    <form id="str-management-presets" noValidate aria-label="Management estimate defaults" data-theme="staypack-workspace"
      className="@container min-w-0 scroll-mt-20 overflow-clip rounded-2xl border border-base-300 bg-base-100 text-base-content"
      onChange={clearFeedback} onSubmit={handleSubmit(save)}>
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 pt-5 sm:px-6 sm:pt-6">
        <div>
          <h2 className="font-display text-2xl">Management estimate defaults</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            {automatic
              ? <>{isDirty ? "After saving, new reports will start with " : "New reports start with "}<strong className="font-semibold text-base-content [overflow-wrap:anywhere]">{automatic.name || "your company preset"}</strong>.</>
              : fields.length ? "Without an automatic preset, new reports start with the property’s market benchmark."
              : "Choose starting assumptions for your short-term rental reports."}
          </p>
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">{fields.length} of 5 presets</span>
      </header>
      <fieldset disabled={busy} className="min-w-0 space-y-4 px-4 py-5 sm:px-6 sm:py-6">
        <legend className="sr-only">Management presets</legend>
        {!fields.length && <div className="flex items-start gap-4 rounded-xl bg-base-200/60 p-4 sm:p-5">
          <SlidersHorizontal aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <div><h3 className="font-sans text-base font-semibold">New reports use the market benchmark</h3>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">Set a company uplift to apply automatically, or add a property preset your team can choose for individual reports.</p></div>
        </div>}
        <div className="space-y-3">
          {fields.map((field, index) => {
            const preset = values[index] ?? field;
            const path = `presets.${index}` as const;
            return <details key={field.formKey} open={field.id === newId} className="group/preset rounded-xl border border-base-300">
              <summary id={`summary-${field.id}`} className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 @[26rem]:grid-cols-[minmax(0,1fr)_auto_auto] [&::-webkit-details-marker]:hidden">
                <span className="col-start-1 row-start-1 min-w-0">
                  <span className="block text-base font-semibold [overflow-wrap:anywhere]">{preset.name.trim() || "New property preset"}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{describePreset(preset, currency)}</span>
                </span>
                {preset.isDefault && <span className="du-badge du-badge-sm col-start-1 row-start-2 h-auto justify-self-start bg-accent px-2 py-1 text-accent-content @[26rem]:col-start-2 @[26rem]:row-start-1">Automatic</span>}
                <ChevronDown aria-hidden="true" className="col-start-2 row-start-1 size-4 group-open/preset:rotate-180 @[26rem]:col-start-3" />
              </summary>
              <div className="space-y-4 border-t border-base-300 p-4 sm:p-5">
                <div className={pair}>
                  <label className={label}>Preset name
                    <input required aria-label="Preset name" className={input} maxLength={80} {...register(`${path}.name`)} {...attributes(`${path}.name`)} />
                    {message(`${path}.name`)}
                  </label>
                  <label className={label}>How this preset works
                    <select className={select} {...register(`${path}.mode`, { onChange: event => {
                      if (event.target.value === "absolute") setValue(`${path}.isDefault`, false, { shouldDirty: true });
                    } })}>
                      <option value="uplift">Management uplift</option>
                      <option value="relative">Adjust rate and occupancy</option>
                      <option value="absolute">Use fixed rate and occupancy</option>
                    </select>
                  </label>
                </div>
                {preset.mode === "uplift" ? (
                  <div className="grid items-start gap-4 sm:grid-cols-[minmax(9rem,0.65fr)_minmax(0,1.35fr)]">
                    {numberField(index, "upliftPercent", "Management uplift (%)", -100, 300, 0.1)}
                    <div className="rounded-lg bg-base-200/55 px-4 py-3">
                      <p className="text-xs text-muted-foreground">Example estimated gross STR revenue</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-base tabular-nums">
                        <span>{formatCurrency(60000, currency)}</span><ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
                        <span className="sr-only">adjusted to</span>
                        <strong>{Number.isFinite(preset.upliftPercent) && preset.upliftPercent >= -100 && preset.upliftPercent <= 300
                          ? formatCurrency(60000 * (1 + preset.upliftPercent / 100), currency) : "—"}</strong>
                      </p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">Annual example. The uplift adjusts nightly rate and occupancy within the available nights.</p>
                    </div>
                  </div>
                ) : preset.mode === "relative" ? (
                  <div className={pair}>
                    {numberField(index, "adrPercent", "Nightly rate adjustment (%)", -99, 300, 0.1)}
                    {numberField(index, "occupancyPoints", "Occupancy adjustment (percentage points)", -100, 100, 0.1)}
                  </div>
                ) : (
                  <div className={pair}>
                    {numberField(index, "nightlyRate", `Nightly rate (${currency})`, 0.01, 100000, 0.01)}
                    {numberField(index, "occupancyRate", "Annual occupancy (%)", 0, 100, 0.01)}
                  </div>
                )}
                {preset.mode !== "absolute" && <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                  <input type="checkbox" className="du-checkbox du-checkbox-sm" {...register(`${path}.isDefault`, { onChange: event => {
                    if (event.target.checked) fields.forEach((_, other) => {
                      if (other !== index) setValue(`presets.${other}.isDefault`, false, { shouldDirty: true });
                    });
                  } })} />Apply automatically to new reports
                </label>}
                <details className="rounded-lg bg-base-200/45 px-3">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Availability &amp; report wording</summary>
                  <div className="space-y-4 pb-4">
                    <div className={pair}>
                      {numberField(index, "assumptions.unavailableNights", "Unavailable nights / year", 0, 365, 1)}
                      <label className={label}>Operating stage
                        <select className={select} {...register(`${path}.assumptions.listingStage`)}>
                          <option value="established">Established listing</option><option value="launch_year">Launch year</option>
                        </select>
                      </label>
                    </div>
                    <label className={label}>Basis for these assumptions
                      <textarea required aria-label="Basis for these assumptions" className="du-textarea scroll-mt-20 scroll-mb-32 font-normal mt-1.5 w-full border-base-content/45 text-base sm:text-sm" rows={3} maxLength={300}
                        {...register(`${path}.assumptions.rationale`)} {...attributes(`${path}.assumptions.rationale`)} />
                      {message(`${path}.assumptions.rationale`)}
                    </label>
                    <p className="text-sm text-muted-foreground">Occupancy is the share of all 365 nights booked. Allow time for a new listing to build reviews.</p>
                  </div>
                </details>
                <button type="button" aria-label={`Remove preset ${index + 1}`} className="du-btn du-btn-ghost min-h-11 text-error" onClick={() => {
                  const next = fields[index + 1] ?? fields[index - 1];
                  clearFeedback();
                  remove(index);
                  requestAnimationFrame(() => document.getElementById(next ? `summary-${next.id}` : "add-company-preset")?.focus());
                }}>
                  <Trash2 aria-hidden="true" className="size-4" />Remove preset
                </button>
              </div>
            </details>;
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <button id="add-company-preset" type="button" className="du-btn du-btn-outline min-h-11" disabled={fields.length >= 5} onClick={() => addPreset("uplift")}>
            <Plus aria-hidden="true" className="size-4" />{fields.length ? "Add uplift preset" : "Set up company defaults"}
          </button>
          <button type="button" className="du-btn du-btn-ghost min-h-11" disabled={fields.length >= 5} onClick={() => addPreset("absolute")}>Add property preset</button>
        </div>
        {fields.length > 0 && <p className="text-sm leading-5 text-muted-foreground">One preset can apply automatically. Your team reviews these assumptions for each new report.</p>}
      </fieldset>
      {(fields.length > 0 || isDirty || saved) && <SettingsFormFooter state={state}
        cleanMessage={saved ? "Defaults saved. Existing reports keep their saved assumptions." : "Presets up to date"}
        saveLabel="Save management defaults" onDiscard={() => { reset(); clearFeedback(); }} error={error} />}
      {!onStateChange && <UnsavedListingGuard dirty={isDirty} busy={busy} description="Your management estimate defaults have unsaved changes." />}
    </form>
  );
}
