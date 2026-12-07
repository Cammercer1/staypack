import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { AgencySettingsWorkspace } from "@/components/settings/AgencySettingsWorkspace";
import { requireAgency } from "@/lib/auth/requireUser";

export const metadata: Metadata = { title: "Agency settings" };

export default async function AgencyDetailsPage() {
  const { agency, role } = await requireAgency();
  if (!["owner", "admin"].includes(role)) {
    return (
      <div data-theme="staypack-workspace" className="min-w-0 space-y-6 bg-transparent text-base-content">
        <h1 className="font-display text-4xl tracking-tight sm:text-5xl">Agency settings</h1>
        <section className="max-w-xl rounded-2xl border border-base-300 bg-base-100 p-5 sm:p-7">
          <LockKeyhole aria-hidden="true" className="mb-4 size-6 text-muted-foreground" />
          <h2 className="font-display text-2xl">Admin access required</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Ask an agency owner or admin to update your public profile or management estimate defaults.</p>
          <Link href="/dashboard" className="du-btn du-btn-outline mt-4 min-h-11">Back to dashboard</Link>
        </section>
      </div>
    );
  }
  return <AgencySettingsWorkspace agency={agency} />;
}
