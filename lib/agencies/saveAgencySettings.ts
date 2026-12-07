import type { Agency } from "@/lib/types";
import type { AgencySettingsSection, selectAgencySettings } from "./settingsInput";

export async function saveAgencySettings(section: AgencySettingsSection, values: ReturnType<typeof selectAgencySettings>): Promise<Agency> {
  const response = await fetch("/api/agencies", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...values, settings_section: section }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.agency) {
    throw new Error(payload?.error || "We couldn’t save your changes. Please try again.");
  }
  return payload.agency;
}
