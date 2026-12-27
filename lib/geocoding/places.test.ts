import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { autocompleteAddresses, completePlaceAddress, searchPlaceProperties } from "./places";
const request = vi.fn();
const session = "04a22f81-999e-4c8d-b164-51b706029580";
beforeEach(() => { vi.stubEnv("GOOGLE_MAPS_API_KEY", "server-secret"); vi.stubGlobal("fetch", request); request.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("uses Australian Places suggestions, limits fields, and ranks the exact unit/street numbers first", async () => {
  request.mockResolvedValue({ ok: true, json: async () => ({ suggestions: ["22a/12", "12/22a"].map((number) => ({ placePrediction: { placeId: number, text: { text: `${number} New Street, Bondi NSW` }, structuredFormat: { mainText: { text: `${number} New Street` }, secondaryText: { text: "Bondi NSW" } } } })) }) });
  const result = await autocompleteAddresses("12/22A New Street Bon", session);
  expect(result[0].mainText).toBe("12/22a New Street");
  expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({ includedRegionCodes: ["au"], sessionToken: session });
  expect(request.mock.calls[0][1].headers["X-Goog-Api-Key"]).toBe("server-secret");
  expect(JSON.stringify(result)).not.toContain("server-secret");
});
it("completes the postcode without losing the selected unit or street range", async () => {
  request.mockResolvedValue({ ok: true, json: async () => ({ formattedAddress: "8 Ascot St, Kensington NSW 2033", addressComponents: [
    { longText: "Australia", shortText: "AU", types: ["country"] },
    { longText: "Kensington", types: ["locality"] },
    { shortText: "NSW", types: ["administrative_area_level_1"] },
    { longText: "2033", types: ["postal_code"] },
  ] }) });
  expect(await completePlaceAddress("building", session, "18/8-12 Ascot Street, Kensington NSW")).toBe("18/8-12 Ascot Street, Kensington NSW 2033");
  expect(request.mock.calls[0][0]).toContain(`sessionToken=${session}`);
});
it.each(["21/8-12 ascot st", "21 / 8 – 12 ascot st", "Unit 21/8—12 ascot st", "Apartment 21, 8-12 ascot st"])("preserves the unit and building range for %s", async (input) => {
  request.mockResolvedValue({ ok: true, json: async () => ({ suggestions: [
    "8 12/21 Ascot Street", "8–12 Ascot Street", "8-14 Ascot Street", "22/8-12 Ascot Street", "21/8-12 Ascot Street",
  ].map((text, index) => ({ placePrediction: { placeId: String(index), text: { text: `${text}, Kensington NSW, Australia` }, structuredFormat: { mainText: { text }, secondaryText: { text: "Kensington NSW" } } } })) }) });
  const result = await autocompleteAddresses(input, session);
  expect(JSON.parse(request.mock.calls[0][1].body).input).toBe("8-12 ascot st");
  expect(result).toEqual([{ placeId: "1", mainText: "21/8-12 Ascot Street", address: "21/8-12 Ascot Street, Kensington NSW, Australia", secondaryText: "Kensington NSW" }]);
});
it.each(["Unit 2, 24A Example Street", "24A Example Street, Unit 2"])("keeps the full unit in suggestions and completed addresses for %s", async street => {
  request.mockResolvedValueOnce(Response.json({ suggestions: [{ placePrediction: {
    placeId: "2", text: { text: street + ", Kensington NSW, Australia" },
    structuredFormat: { mainText: { text: "Unit 2" }, secondaryText: { text: "24A Example Street, Kensington NSW" } },
  } }] })).mockResolvedValueOnce(Response.json({ formattedAddress: "24A Example Street, Kensington NSW 2033",
    addressComponents: [{ shortText: "AU", types: ["country"] }, { longText: "Kensington", types: ["locality"] },
      { shortText: "NSW", types: ["administrative_area_level_1"] }, { longText: "2033", types: ["postal_code"] }],
  }));
  const [result] = await autocompleteAddresses(street, session);
  expect(JSON.parse(request.mock.calls[0][1].body).input).toBe("2/24A Example Street");
  expect(result).toMatchObject({ mainText: "2/24A Example Street", address: "2/24A Example Street, Kensington NSW, Australia" });
  expect(await completePlaceAddress("2", session, street + ", Kensington NSW")).toBe("2/24A Example Street, Kensington NSW 2033");
});
it("retains a typed US apartment and ZIP+4 on the property candidate", async () => {
  request.mockResolvedValueOnce(Response.json({ suggestions: [{ placePrediction: {
    placeId: "2", text: { text: "616 N Croft Ave, West Hollywood CA" }, structuredFormat: { mainText: { text: "616 N Croft Ave" } },
  } }] })).mockResolvedValueOnce(Response.json({ formattedAddress: "616 N Croft Ave, West Hollywood CA 90048-1234",
    addressComponents: [{ shortText: "US", types: ["country"] }, { longText: "West Hollywood", types: ["locality"] },
      { shortText: "CA", types: ["administrative_area_level_1"] }, { longText: "90048", types: ["postal_code"] },
      { longText: "1234", types: ["postal_code_suffix"] }],
  }));
  const [candidate] = await searchPlaceProperties("616 N Croft Ave, Apt 2, West Hollywood CA 90048-1234", "US");
  expect(candidate).toMatchObject({ streetAddress: "616 N Croft Ave Apt 2", postcode: "90048-1234" });
});
it("completes a ZIP+4 address while preserving a US apartment after the comma", async () => {
  request.mockResolvedValueOnce(Response.json({ formattedAddress: "616 Croft Ave, West Hollywood CA 90048-1234",
    addressComponents: [{ shortText: "US", types: ["country"] }, { longText: "West Hollywood", types: ["locality"] },
      { shortText: "CA", types: ["administrative_area_level_1"] }, { longText: "90048", types: ["postal_code"] },
      { longText: "1234", types: ["postal_code_suffix"] }],
  }));
  expect(await completePlaceAddress("2", session, "616 N Croft Ave, Apt 2, West Hollywood CA", "US")).toBe("616 N Croft Ave Apt 2, West Hollywood CA 90048-1234");
});
it("does not invent a range or attach a unit to a reversed address when no building matches", async () => {
  request.mockResolvedValue({ ok: true, json: async () => ({ suggestions: ["8 Ascot Street", "12/21 Ascot Street", "8-10 Ascot Street"].map((text) => ({ placePrediction: { placeId: text, text: { text: `${text}, Kensington NSW` } } })) }) });
  expect(await autocompleteAddresses("21/8-12 Ascot Street Kensington", session)).toEqual([]);
});
it("fails cleanly without a key or when Google rejects the request", async () => {
  vi.stubEnv("GOOGLE_MAPS_API_KEY", "");
  await expect(autocompleteAddresses("Ascot", session)).rejects.toThrow("still type");
  expect(request).not.toHaveBeenCalled();
  vi.stubEnv("GOOGLE_MAPS_API_KEY", "server-secret");
  request.mockResolvedValue({ ok: false });
  await expect(autocompleteAddresses("Ascot", session)).rejects.toThrow("still type");
});
it("keeps an explicitly typed US direction and apartment when autocomplete returns only the building", async () => {
  request.mockResolvedValue({ ok: true, json: async () => ({ suggestions: [
    "616 Croft Ave", "616 Croft Ave Apt 3", "618 Croft Ave", "616 S Croft Ave",
  ].map((text) => ({ placePrediction: { placeId: text, text: { text: `${text}, West Hollywood, CA, USA` }, structuredFormat: { mainText: { text }, secondaryText: { text: "West Hollywood, CA, USA" } } } })) }) });
  const result = await autocompleteAddresses("616 N Croft Ave, Apt 2, West Hollywood CA 90048", session, "US");
  expect(result).toEqual([{ placeId: "616 Croft Ave", mainText: "616 N Croft Ave Apt 2", address: "616 N Croft Ave Apt 2, West Hollywood, CA, USA", secondaryText: "West Hollywood, CA, USA" }]);
  expect(JSON.parse(request.mock.calls[0][1].body).includedRegionCodes).toEqual(["us"]);
});
it("keeps a US apartment written after a comma when completing the ZIP", async () => {
  request.mockResolvedValue({ ok: true, json: async () => ({ formattedAddress: "616 Croft Ave, West Hollywood, CA 90048", addressComponents: [
    { shortText: "US", types: ["country"] }, { longText: "West Hollywood", types: ["locality"] },
    { shortText: "CA", types: ["administrative_area_level_1"] }, { longText: "90048", types: ["postal_code"] },
  ] }) });
  expect(await completePlaceAddress("croft", session, "616 N Croft Ave, Apt 2, West Hollywood", "US")).toBe("616 N Croft Ave Apt 2, West Hollywood CA 90048");
});
