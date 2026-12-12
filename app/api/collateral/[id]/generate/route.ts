import { NextResponse } from "next/server";
import { requireCollateralAccess } from "@/lib/auth/requireUser";
import { generateCollateralDocument } from "@/lib/collateral/generateCollateralDocument";
import { collateralPhotoRequirementError } from "@/lib/listings/collateralPhotoRequirements";
import { collateralPurposeMismatchError } from "@/lib/listings/collateralPurposeGuard";
import { resolveCollateralTemplateId } from "@/lib/collateral/templates/resolveTemplateId";
import { isBusinessCardDocument, isSocialPostsDocument } from "@/lib/collateral/templates/types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { supabase, agency, listing, collateral } =
      await requireCollateralAccess(id);

    if (collateral.type === "str_report") {
      return NextResponse.json(
        { error: "Use the short-term rental appraisal flow for this marketing asset" },
        { status: 400 },
      );
    }

    if (collateral.type === "lease_appraisal") {
      return NextResponse.json(
        {
          error:
            "Use the rental appraisal editor to regenerate this appraisal",
        },
        { status: 400 },
      );
    }

    if (collateral.type === "sales_appraisal") {
      return NextResponse.json(
        {
          error: "Use the property appraisal editor to regenerate this appraisal",
        },
        { status: 400 },
      );
    }

    const social = collateral.type === "social_posts";
    const conflict = () =>
      NextResponse.json(
        {
          error:
            "This design changed. Reopen it before restoring the original.",
        },
        { status: 409 },
      );
    if (
      social &&
      collateral.document_json &&
      isSocialPostsDocument(collateral.document_json)
    ) {
      const expected = request.headers.get("X-Social-Revision") ?? "initial";
      if (
        expected !== (collateral.document_json.revision ?? "initial") ||
        collateral.status === "archived"
      )
        return conflict();
    }

    if (listing) {
      const purposeError = collateralPurposeMismatchError(listing, collateral.type);
      if (purposeError) {
        return NextResponse.json({ error: purposeError }, { status: 400 });
      }

      const photoError = collateralPhotoRequirementError(listing, collateral.type);
      if (photoError) {
        return NextResponse.json({ error: photoError }, { status: 400 });
      }
    } else if (collateral.type !== "agent_business_card") {
      return NextResponse.json(
        { error: "This collateral type requires a listing" },
        { status: 400 },
      );
    }

    const { data: agencyAgents } = await supabase
      .from("agent_profiles")
      .select("*")
      .eq("agency_id", agency.id);

    const agentProfile =
      listing?.agent_profile_id != null
        ? agencyAgents?.find((agent) => agent.id === listing.agent_profile_id) ??
          null
        : agencyAgents?.find((agent) => agent.is_default && !agent.archived_at) ?? agencyAgents?.find((agent) => !agent.archived_at) ?? null;

    const documentJson = await generateCollateralDocument({
      agency,
      listing,
      collateral,
      supabase,
      agentProfile,
      agencyAgents: agencyAgents ?? [],
    });

    const templateId = resolveCollateralTemplateId(agency, collateral);
    const generatedAt = new Date().toISOString();

    if (social && isSocialPostsDocument(documentJson))
      documentJson.revision = crypto.randomUUID();
    let update = supabase
      .from("collateral_items")
      .update({
        document_json: documentJson,
        template_id: templateId,
        qr_code_url: isBusinessCardDocument(documentJson)
          ? documentJson.assets.qr_code_url || null
          : null,
        status: "generated",
        generated_at: generatedAt,
      })
      .eq("id", collateral.id);
    if (social)
      update = update
        .eq("updated_at", collateral.updated_at)
        .neq("status", "archived");
    const { data, error } = social
      ? await update.select("*").maybeSingle()
      : await update.select("*").single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (!data) return conflict();
    return NextResponse.json({ collateral: data });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to generate collateral",
      },
      { status: 400 },
    );
  }
}
