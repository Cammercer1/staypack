import { lookupMediaSchema } from "@/lib/listings/propertyLookupTypes";
import { countryName } from "@/lib/property-market";
import { agencyCountry } from "@/lib/property-market/agencyCountry";
import { requireAgency } from "@/lib/auth/requireUser";
import { privateJson, strApiError } from "@/lib/str-appraisals/api";
import { addressSearch } from "@/lib/listings/addressSearch";

export async function GET(request: Request) {
  try {
    const { supabase, agency } = await requireAgency();
    const params = new URL(request.url).searchParams;
    const term = params.get("q")?.trim().slice(0,160) ?? "";
    const previews = params.get("preview") === "1";
    const search = addressSearch(term, agencyCountry(agency));
    const { filterLocality } = search;
    const size = filterLocality ? 100 : 20;
    const properties = [];
    for (let offset = 0; ; offset += size) {
      // Search results only need a thumbnail. Avoid loading complete galleries
      // or exposing provider data on every keystroke.
      const columns = "id,property_address,suburb,state,postcode,hero_image_url,listing_purpose";
      const library = supabase.from("listings");
      let query = (previews
        ? library.select(`${columns},first_media:scraped_listing_json->propertyLookup->media->0,second_media:scraped_listing_json->propertyLookup->media->1`)
        : library.select(columns))
        .eq("agency_id",agency.id).eq("country",countryName(agencyCountry(agency))).neq("status","archived")
        .order("updated_at",{ascending:false}).order("id").range(offset, offset + size - 1);
      if (term) query = query.regexIMatch("property_address", search.streetPattern);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      properties.push(...(filterLocality ? rows.filter(search.matches) : rows));
      if (rows.length < size || properties.length >= 20) break;
    }
    return privateJson({ properties: properties.slice(0,20).map(row => {
      const { first_media, second_media, ...property }: typeof row & { first_media?: unknown; second_media?: unknown } = row;
      if (previews && !property.hero_image_url) {
        for (const item of [first_media, second_media]) {
          const media = lookupMediaSchema.safeParse(item);
          if (media.success && media.data.role === "photo" && /^https?:\/\//i.test(media.data.url)) {
            return { ...property, preview_image_url: media.data.url };
          }
        }
      }
      return property;
    }) });
  } catch (error) { return strApiError(error); }
}
