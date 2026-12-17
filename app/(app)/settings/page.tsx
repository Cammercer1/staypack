import { redirect } from "next/navigation";
import { requireAgency } from "@/lib/auth/requireUser";
import { managesOffice } from "@/lib/auth/permissions";

export default async function SettingsPage() {
  const { role } = await requireAgency();
  redirect(managesOffice(role) ? "/settings/brand" : "/settings/team");
}
