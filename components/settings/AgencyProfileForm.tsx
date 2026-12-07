"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFormState, useWatch } from "react-hook-form";
import type { z } from "zod";
import { Eye, Link2 } from "lucide-react";
import { agencyDetailsSchema } from "@/lib/agencies/settingsInput";
import { saveAgencySettings } from "@/lib/agencies/saveAgencySettings";
import { getAgencyLogoUrl } from "@/lib/branding/logos";
import { marketForCountry } from "@/lib/property-market";
import type { Agency } from "@/lib/types";
import { UnsavedListingGuard } from "@/components/listings/UnsavedListingGuard";
import { BrandAgencyPreviewCard } from "./BrandAgencyPreviewCard";
import { SettingsFormFooter, type SettingsEditState } from "./SettingsFormFooter";

type Details = z.infer<typeof agencyDetailsSchema>;
function detailsFromAgency(agency: Agency): Details {
  return {
    name: agency.name, slug: agency.slug, country_code: agency.country_code ?? "AU",
    email: agency.email ?? "", phone: agency.phone ?? "", website_url: agency.website_url ?? "",
  };
}

const inputClass = "du-input scroll-mt-20 scroll-mb-32 min-h-11 w-full min-w-0 rounded-lg border-base-content/45 bg-base-100 text-base aria-invalid:border-error sm:text-sm";
const labelClass = "mb-2 block text-sm font-semibold";
const sectionClass = "min-w-0 space-y-4 px-4 py-5 sm:px-6";

export function AgencyProfileForm({ agency, onStateChange }: {
  agency: Agency;
  onStateChange?: (state: SettingsEditState) => void;
}) {
  const router = useRouter();
  const [baseline, setBaseline] = useState(() => detailsFromAgency(agency));
  const [saveError, setSaveError] = useState("");
  const { register, handleSubmit, reset, control, formState: { isReady } } = useForm<Details>({
    defaultValues: baseline,
    resolver: zodResolver(agencyDetailsSchema),
  });
  const { errors, isSubmitting } = useFormState({ control });
  const draft = { ...baseline, ...useWatch({ control }) };
  const isDirty = (Object.keys(baseline) as (keyof Details)[]).some(key => draft[key] !== baseline[key]);
  const market = marketForCountry(draft.country_code);
  const state: SettingsEditState = isSubmitting ? "saving" : isDirty ? "dirty" : "clean";
  useEffect(() => { onStateChange?.(state); }, [onStateChange, state]);

  function discard() {
    reset(baseline);
    setSaveError("");
  }
  async function save(values: Details) {
    setSaveError("");
    try {
      const saved = detailsFromAgency(await saveAgencySettings("details", values));
      setBaseline(saved);
      reset(saved);
      if (saved.country_code !== baseline.country_code) router.refresh();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Your profile couldn’t be saved. Try again.");
    }
  }

  function textField(key: "name" | "email" | "phone" | "website_url" | "slug", label: string, autoComplete: string, optional = false) {
    const error = errors[key]?.message;
    return (
      <div className="min-w-0">
        <label htmlFor={key} className={labelClass}>
          {label}{optional && <span className="ml-1.5 text-xs font-normal text-muted-foreground">Optional</span>}
        </label>
        <input id={key} aria-label={label} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
          inputMode={key === "website_url" ? "url" : undefined}
          autoComplete={autoComplete} autoCapitalize={key === "name" ? "words" : "none"}
          spellCheck={key === "name"} required={!optional} aria-invalid={Boolean(error)}
          aria-describedby={[error && key + "-error", key === "slug" && "listing-link-example"].filter(Boolean).join(" ") || undefined}
          className={inputClass} defaultValue={baseline[key]} {...register(key)} />
        {error && <p id={key + "-error"} role="alert" className="mt-1.5 text-sm text-error">{error}</p>}
      </div>
    );
  }

  return (
    <div data-theme="staypack-workspace" className="@container min-w-0 bg-transparent text-base-content">
      <div className="grid items-start gap-6 @[52rem]:grid-cols-[minmax(0,1fr)_minmax(16rem,0.49fr)]">
        <form noValidate aria-label="Agency profile" aria-busy={!isReady || isSubmitting} onSubmit={handleSubmit(save)} onChange={() => setSaveError("")}
          className="min-w-0 overflow-clip rounded-2xl border border-base-300 bg-base-100">
          <fieldset disabled={!isReady || isSubmitting} className="min-w-0 divide-y divide-base-300">
            <legend className="sr-only">Agency profile</legend>
            <section className={sectionClass} aria-labelledby="identity-heading">
              <h2 id="identity-heading" className="font-display text-2xl">Agency identity</h2>
              <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                {textField("name", "Agency name", "organization")}
                <div className="min-w-0">
                  <label htmlFor="country_code" className={labelClass}>Agency country</label>
                  <select id="country_code" defaultValue={baseline.country_code} aria-describedby="agency-country-hint"
                    className="du-select scroll-mt-20 scroll-mb-32 min-h-11 w-full rounded-lg border-base-content/45 text-base sm:text-sm" {...register("country_code")}>
                    <option value="AU">Australia</option><option value="US">United States</option>
                  </select>
                </div>
              </div>
              <p id="agency-country-hint" className="text-sm leading-5 text-muted-foreground">
                {market.country === "US" ? "US property searches, USD and monthly rent." : "Australian property searches, AUD and weekly rent."} Saved documents keep their original figures.
              </p>
            </section>
            <section className={sectionClass} aria-labelledby="public-contact-heading">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <h2 id="public-contact-heading" className="font-display text-2xl">Public contact details</h2>
                  <a href="#agency-contact-preview" aria-label="Preview contact card"
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline @[52rem]:hidden">
                    <Eye aria-hidden="true" className="size-4" />Preview
                  </a>
                </div>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">Choose which contact details to show on your branded materials.</p>
              </div>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {textField("email", "Contact email", "email", true)}
                {textField("phone", "Contact phone", "tel", true)}
                <div className="sm:col-span-2">{textField("website_url", "Website", "url", true)}</div>
              </div>
            </section>
            <section className={sectionClass} aria-labelledby="listing-link-heading">
              <h2 id="listing-link-heading" className="font-display text-2xl">Public listing links</h2>
              {textField("slug", "Public link name", "off")}
              <p id="listing-link-example" className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
                <Link2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">Example link · staypack.app/<strong className="font-semibold text-base-content">{draft.slug || "your-agency"}</strong>/l/example-property</span>
              </p>
            </section>
          </fieldset>
          <SettingsFormFooter state={state} cleanMessage="Profile up to date" saveLabel="Save changes" onDiscard={discard} error={saveError} />
        </form>
        <BrandAgencyPreviewCard preview={draft} logo={getAgencyLogoUrl(agency, "light")} />
      </div>
      {!onStateChange && <UnsavedListingGuard dirty={isDirty} busy={isSubmitting} description="Your agency profile has unsaved changes." />}
    </div>
  );
}
