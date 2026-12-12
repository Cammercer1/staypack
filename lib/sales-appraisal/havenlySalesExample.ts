import type { FinalReportJson, SaleCompCard } from "@/lib/types";
import { getLeaseAppraisalPlaygroundReport } from "@/lib/lease-appraisal/leaseAppraisalPlayground";
import { SALES_APPRAISAL_DISCLAIMER } from "./salesAppraisalDisclaimer";
import { SALES_APPRAISAL_COMPARABLE_DISCLAIMER } from "./comparableEvidenceCopy";

// Synthetic prices, streets and dates. Reuse the Gold Coast playground photography only.
const sales = [
  ["504/11 River Walk", 1_080_000, "2026-05-08", 95],
  ["807/45 Ocean Parade", 1_225_000, "2026-05-29", null],
  ["1106/2 Beach Lane", 1_365_000, "2026-04-18", 118],
  ["903/22 River Walk", 1_280_000, "2026-04-30", 110],
  ["1204/61 Ocean Parade", 1_435_000, "2026-03-21", 123],
  ["1502/12 Beach Lane", 1_510_000, "2026-02-13", 141],
] as const;

export function havenlySalesExample(mixed = false): FinalReportJson {
  const base = getLeaseAppraisalPlaygroundReport();
  const comps: SaleCompCard[] = sales.map(([street, price, date, area], index) => {
    const listed = mixed && index >= 4;
    return {
      listing_id: `example-${index}`, listing_url: "", name: street, suburb: "Surfers Paradise",
      sale_status: listed ? "for_sale" : "sold", sold_date: listed ? null : date,
      thumbnail_url: base.ltr_enrichment!.comps[index].thumbnail_url,
      price: listed ? null : price, price_display: listed ? index === 4 ? "Offers over $1,400,000" : "By negotiation" : null,
      property_type: "apartment", bedrooms: 2, bathrooms: index ? 2 : 1,
      car_spaces: index === 5 ? 2 : 1, floor_area_sqm: area,
    };
  });
  const [balcony, living, coastline, dining, lounge] = base.property.selected_image_urls;
  const sold = comps.filter(item => item.sale_status === "sold").length;
  const estimate = { price_min: 1_220_000, price_max: 1_380_000, price_midpoint: 1_300_000 };
  return {
    ...base, version: "sales_appraisal_v1", template_id: "classic-sales-appraisal",
    property: { ...base.property, address: "1201/18 Ocean Parade, Surfers Paradise", listing_url: "", display_price: "",
      hero_image_url: coastline, selected_image_urls: [coastline, living, dining, balcony, lounge] },
    sale_estimate: estimate, ltr_enrichment: null,
    sales_enrichment: { comp_count: comps.length, sold_comp_count: sold, for_sale_comp_count: comps.length - sold,
      price_range: { p25: estimate.price_min, p50: estimate.price_midpoint, p75: estimate.price_max }, comps },
    copy: {
      ...base.copy,
      heading: "A coastal outlook in the heart of Surfers Paradise",
      blurb: "The view is the first thing buyers will notice. The second bathroom, secure parking and generous living space give them reasons to stay. We’d show the connection between the living room and balcony in the first few photographs.",
      appeal_points: [
        "An elevated balcony with views across the river and coastline",
        "An open living and dining area with natural light on two sides",
        "Two bathrooms, giving guests their own space",
        "Secure parking close to the beach and light rail",
      ],
      methodology_note: "We compared two-bedroom apartments in Surfers Paradise, looking at the outlook, floor area, condition and parking. The range also allows for differences in how each building is maintained.",
      comparable_evidence: "The apartment at 903/22 River Walk is a useful reference. It has the same bedroom, bathroom and parking configuration. The lower sale at 504/11 River Walk had just one bathroom. A higher floor or a wider view can change what a buyer is prepared to pay.",
      disclaimer: SALES_APPRAISAL_DISCLAIMER, comparable_disclaimer: SALES_APPRAISAL_COMPARABLE_DISCLAIMER,
    },
  };
}
