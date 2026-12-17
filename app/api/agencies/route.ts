import { parseAgencySettingsUpdate } from "@/lib/agencies/settingsInput";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  requireAgencyAdmin,
  requireUser,
  getAgencyMembership,
} from "@/lib/auth/requireUser";
import { agencySchema } from "@/lib/validation/schemas";
import {
  discoverStaleAgencySlugsInPublicUrls,
  syncAgencyPublicUrls,
} from "@/lib/agencies/syncAgencyPublicUrls";
import { normalizeAgencyBrandPayload } from "@/lib/branding/normalize";

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const existing = await getAgencyMembership(user.id);

    if (existing) {
      return NextResponse.json(
        {
          error: "Agency already exists. Update your existing agency instead.",
        },
        { status: 409 },
      );
    }

    const body = agencySchema.parse(await request.json());
    const admin = createAdminClient();
    const payload = normalizeAgencyBrandPayload(body);

    const { data: agency, error } = await admin.rpc("start_office", { p_actor: user.id, p_fields: payload });
    if (error) {
      const conflict = error.code === "23505";
      return NextResponse.json({ error: conflict ? "The agency address or account is already in use." : "Unable to create agency." }, { status: conflict ? 409 : 400 });
    }
    return NextResponse.json({ agency });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to create agency",
      },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const { supabase, agency } = await requireAgencyAdmin();
    const payload = parseAgencySettingsUpdate(await request.json(), agency);
    const nextSlug =
      typeof payload.slug === "string" ? payload.slug : agency.slug;
    const slugChanged = nextSlug !== agency.slug;
    const staleSlugs = await discoverStaleAgencySlugsInPublicUrls(
      supabase,
      agency.id,
      nextSlug,
    );
    const slugAliases = [
      ...new Set([
        ...(agency.slug_aliases ?? []),
        ...(slugChanged ? [agency.slug] : []),
        ...staleSlugs,
      ]),
    ];
    const updatePayload =
      slugAliases.length > (agency.slug_aliases?.length ?? 0) || slugChanged
        ? { ...payload, slug_aliases: slugAliases }
        : payload;

    const { data, error } = await supabase
      .from("agencies")
      .update(updatePayload)
      .eq("id", agency.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await syncAgencyPublicUrls(supabase, agency.id, data.slug);

    return NextResponse.json({ agency: data });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to update agency",
      },
      { status: 400 },
    );
  }
}

export async function GET() {
  try {
    const { user } = await requireUser();
    const membership = await getAgencyMembership(user.id);

    if (!membership) {
      return NextResponse.json({ agency: null });
    }

    return NextResponse.json({ agency: membership.agency, can_manage_str_defaults: ["owner", "admin"].includes(membership.role) });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unable to load agency",
      },
      { status: 400 },
    );
  }
}
