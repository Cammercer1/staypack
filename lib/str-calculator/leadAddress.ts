import { airroiPropertyKey } from "@/lib/airroi/propertyIdentity";
import { parsePropertyAddress as calculatorLeadAddress } from "@/lib/listings/parsePropertyAddress";

export { calculatorLeadAddress };

/** A server-saved geocode may correct locality, but must never replace a unit,
 * street or state. Incomplete or ambiguous addresses still need manual review. */
export function canonicalCalculatorLeadAddress(address: string, country: "AU" | "US", canonicalAddress: unknown) {
  if (typeof canonicalAddress !== "string") return null;
  const submitted = calculatorLeadAddress(address, country);
  const canonical = calculatorLeadAddress(canonicalAddress, country);
  if (submitted.state !== canonical.state || !airroiPropertyKey({ ...submitted, country })) return null;
  const canonicalKey = airroiPropertyKey({ ...canonical, country });
  if (!canonicalKey || canonicalKey !== airroiPropertyKey({ ...submitted,
    suburb: canonical.suburb, postcode: canonical.postcode, country })) return null;
  return canonical;
}
