import { reviewSavedAppraisalPhotos } from "@/lib/listings/savedAppraisalPhotos";
import { managesOffice } from "@/lib/auth/permissions";
import { countryName } from "@/lib/property-market";
import { assertPropertyCountry } from "@/lib/property-market/agencyCountry";
import { NextResponse } from "next/server";
import { requireListingAccess } from "@/lib/auth/requireUser";
import { prepareListingPatch } from "@/lib/listings/prepareListingInput";
import { updateListingSchema } from "@/lib/validation/schemas";
import { isConfirmedStrReport } from "@/lib/str-appraisals/classification";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { supabase, listing, agency } = await requireListingAccess(id);
    const searchParams = new URL(request.url).searchParams;
    const appraisal = searchParams.get("appraisal");
    const review = appraisal === "str" || appraisal === "1";
    // Creation only needs the selected property. Avoid reading every previous
    // proposal, estimate and attachment when an agent opens a saved address.
    if (review || searchParams.get("view") === "finder") {
      assertPropertyCountry(agency, listing);
      if (listing.status !== "active") return NextResponse.json({ error: "Choose an active property." }, { status: 409 });
      return NextResponse.json({ listing: review ? await reviewSavedAppraisalPhotos(listing, { includeProfile: appraisal === "str" }) : listing },
        { headers: { "Cache-Control": "private, no-store" } });
    }

    const { data: reports, error } = await supabase
      .from("reports")
      .select("*")
      .eq("listing_id", listing.id)
      .neq("status", "archived")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({
      listing,
      str_report: reports?.find(isConfirmedStrReport) ?? null,
      reports: reports ?? [],
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to load listing",
      },
      { status: 400 },
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { supabase, listing, agency } = await requireListingAccess(id);
    const body = updateListingSchema.parse(await request.json());
    const country = assertPropertyCountry(agency, { ...listing, ...body });
    if (body.country !== undefined) body.country = countryName(country);
    if (body.custom_landing_url !== undefined || body.landing_template !== undefined) {
      return NextResponse.json({ error: "Choose links on each report instead of the property" }, { status: 410 });
    }
    const { prepared, geocodeWarning } = await prepareListingPatch(body, listing);

    const { data, error } = await supabase
      .from("listings")
      .update(prepared)
      .eq("id", listing.id)
      .eq("agency_id", listing.agency_id)
      .eq("updated_at", listing.updated_at)
      .select("*")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }


    if (!data) return NextResponse.json({ error: "Property changed while saving. Reload and try again." }, { status: 409 });

    return NextResponse.json({
      listing: data,
      geocode_warning: geocodeWarning,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to update listing",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { supabase, listing, role } = await requireListingAccess(id);
    if (!managesOffice(role)) return NextResponse.json({error:"Only an Admin or Owner can archive this record."},{status:403});

    const { error } = await supabase
      .from("listings")
      .update({ status: "archived" })
      .eq("id", listing.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to delete listing",
      },
      { status: 400 },
    );
  }
}
