import { countryName } from "@/lib/property-market";
import { agencyCountry } from "@/lib/property-market/agencyCountry";
import { requireAgency } from "@/lib/auth/requireUser";
import { privateJson, strApiError } from "@/lib/str-appraisals/api";
import { addressSearch } from "@/lib/listings/addressSearch";

export async function GET(request: Request) {
  try {
    const { supabase, agency } = await requireAgency();
    const term = new URL(request.url).searchParams.get("q")?.trim().slice(0,160) ?? "";
    const search = addressSearch(term);
    const { filterLocality } = search;
    const size = filterLocality ? 100 : 20;
    const properties = [];
    for (let offset = 0; ; offset += size) {
      let query = supabase.from("listings").select("id,property_address,suburb,state,postcode,hero_image_url,listing_purpose")
        .eq("agency_id",agency.id).eq("country",countryName(agencyCountry(agency))).neq("status","archived")
        .order("updated_at",{ascending:false}).order("id").range(offset, offset + size - 1);
      if (term) query = query.regexIMatch("property_address", search.streetPattern);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      properties.push(...(filterLocality ? rows.filter(search.matches) : rows));
      if (rows.length < size || properties.length >= 20) break;
    }
    return privateJson({ properties: properties.slice(0,20) });
  } catch (error) { return strApiError(error); }
}
