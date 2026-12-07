import { NextResponse } from "next/server";
import { requireListingAccess } from "@/lib/auth/requireUser";
import { createLeaseAppraisalDraft } from "@/lib/lease-appraisal/generateLeaseAppraisalForListing";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { supabase, agency, user, listing } = await requireListingAccess(id);

    const result = await createLeaseAppraisalDraft({
      supabase,
      agency,
      listing,
      userId: user.id,
    });

    return NextResponse.json({
      report: result.report,
      listing: result.listing,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to create rental appraisal",
      },
      { status: 400 },
    );
  }
}
