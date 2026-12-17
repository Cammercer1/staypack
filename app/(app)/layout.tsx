import { AppShell } from "@/components/app-shell/AppShell";

import { requireUser, getAgencyMembership } from "@/lib/auth/requireUser";
import { AgencyCountryProvider } from "@/components/properties/AgencyCountryProvider";
import { agencyCountry } from "@/lib/property-market/agencyCountry";
import { Suspense } from "react";
import { billingMode } from "@/lib/billing/config";
import Loading from "./loading";

async function AuthenticatedWorkspace({ children }: { children: React.ReactNode }) {
  const { user } = await requireUser();
  const membership = await getAgencyMembership(user.id);
  return (
    <AppShell
      role={membership?.role}
      billing={billingMode() !== "disabled"}
      accessKey={membership ? `${membership.membershipId}:${membership.role}` : undefined}
    >
      <AgencyCountryProvider country={agencyCountry(membership?.agency ?? {})}>
        {children}
      </AgencyCountryProvider>
    </AppShell>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <AppShell>
          <Loading />
        </AppShell>
      }
    >
      <AuthenticatedWorkspace>{children}</AuthenticatedWorkspace>
    </Suspense>
  );
}
