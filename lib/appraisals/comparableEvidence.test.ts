import { describe, it, expect } from "vitest";
import {
  type Home,
  type Observation,
  type Anchor,
  rankEvidence,
  evaluate,
  usableAnchor,
  localEstimate,
  shortlist,
} from "./comparableEvidence";

const at = new Date("2026-12-20T12:00Z");
const home: Home = {
  address: "34/8 Garden Road",
  suburb: "Highett",
  propertyType: "Apartment",
  bedrooms: 2,
  bathrooms: 1,
  carSpaces: 1,
  floorAreaSqm: 72,
  latitude: -37.95,
  longitude: 145.04,
};
const anchor: Anchor = { value: 500, confidence: "high", date: "2026-12-15" };
const ad: Observation = {
  ...home,
  address: "13/8 Garden Rd",
  status: "asking",
  price: 510,
};
const sold: Observation = {
  ...home,
  address: "7 Main St",
  status: "sold",
  soldDate: "2026-12-01",
  price: 500000,
};
const ads = (prices: number[]) =>
  prices.map((price, i) => ({ ...ad, address: i + 1 + " Main Road", price }));
const sales = (prices: number[]) =>
  prices.map((price, i) => ({ ...sold, address: i + 1 + " Main Road", price }));
const rent = (rows: Observation[]) =>
  rankEvidence(home, rows, "lease", at).matches;
const sale = (rows: Observation[]) =>
  rankEvidence(home, rows, "sale", at).matches;

describe("physical evidence before price", () => {
  it("distinguishes units, the building, a duplicate and the subject", () => {
    const matches = rent([
      ad,
      { ...ad, address: "Unit 34, 8 Garden Rd, Highett" },
      { ...ad, address: "8 Garden Rd" },
      { ...ad, address: "13/8 Garden Road, Highett" },
      { ...ad, address: "14/8 Garden Road" },
    ]);
    expect(matches.map((m) => m.row.address)).toEqual([
      "13/8 Garden Rd",
      "14/8 Garden Road",
    ]);
    expect(matches.every((m) => m.sameBuilding)).toBe(true);
  });
  it("keeps unknown facts neutral, records material size differences and ignores lot size for units", () => {
    const match = rent([{ ...ad, floorAreaSqm: 48, landAreaSqm: 72 }])[0];
    expect(match.differences).toContain("33% smaller floor area");
    expect(match.parts.size).toBeLessThan(0);
    expect(match.parts.land).toBe(0);
    expect(
      rent([
        { ...ad, floorAreaSqm: undefined, advertisedCondition: "renovated" },
      ])[0].parts,
    ).toMatchObject({ size: 0, condition: 0 });
  });
  it("uses condition only for comparable claims on both sides", () => {
    const { matches } = rankEvidence(
      { ...home, advertisedCondition: "original" },
      [
        { ...ad, advertisedCondition: "renovated" },
        { ...ad, address: "15/8 Garden Road", advertisedCondition: "original" },
      ],
      "lease",
      at,
    );
    expect(matches.map((m) => m.parts.condition)).toEqual([6, -14]);
  });
  it("does not fill a shortlist with the wrong kind, layout, location or unsupported sales", () => {
    expect(
      sale([
        ad,
        { ...sold, provider: "domain_avm" },
        { ...sold, bedrooms: 1 },
        { ...sold, propertyType: "House" },
        { ...sold, bathrooms: 3 },
        { ...sold, latitude: -33 },
        { ...sold, suburb: "Elsewhere", latitude: undefined },
      ]),
    ).toEqual([]);
    expect(
      sale([{ ...sold, provider: "domain_avm", verifiedType: true }]),
    ).toHaveLength(1);
  });
  it("rejects future and stale entries", () => {
    expect(
      sale(
        ["2026-12-22", "not a date", "2025-11-01"].map((soldDate) => ({
          ...sold,
          soldDate,
        })),
      ),
    ).toEqual([]);
    expect(
      rent([
        { ...ad, ageDays: 91 },
        { ...ad, status: "leased" },
        { ...ad, ageDays: -1 },
      ]),
    ).toEqual([]);
  });
  it("values a nearby match across a boundary over one much farther away", () => {
    const out = rent([
      {
        ...ad,
        address: "7 Other Street",
        suburb: "Neighbour",
        latitude: -37.951,
      },
      { ...ad, address: "9 Park Street", latitude: -37.91 },
    ]);
    expect(out[0].row.address).toBe("7 Other Street");
  });
  it("prefers a confirmed lease over an ad for the same property in either order", () => {
    const lease: Observation = {
      ...ad,
      status: "leased",
      price: 490,
      ageDays: 18,
    };
    for (const rows of [
      [lease, ad],
      [ad, lease],
    ])
      expect(rent(rows).map((m) => m.row.price)).toEqual([490]);
  });
});
describe("independent evidence, advice and display", () => {
  it("keeps the top two physical matches, with no price feedback into the estimate", () => {
    const m = rent(ads([800, 780, 640, 610, 620, 665, 495, 500, 510, 520]));
    const before = localEstimate(m);
    const a = shortlist(m, anchor),
      b = shortlist(m, { ...anchor, value: 650 });
    expect(a.slice(0, 2)).toEqual(b.slice(0, 2));
    expect(a).not.toEqual(b);
    expect(evaluate(m, "lease", at, anchor).local).toEqual(before);
    expect(evaluate(m, "lease", at, { ...anchor, value: 650 }).local).toEqual(
      before,
    );
  });
  it("reports a conflict without letting asking rents move a reliable guide", () => {
    const out = evaluate(
      rent(ads([620, 650, 600, 630, 640, 625])),
      "lease",
      at,
      anchor,
    );
    expect(out.weight).toBe(0);
    expect(out.candidate).toBe(500);
    expect(out.disagreement).toBe(true);
    expect(out.review).toContain(
      "Local asking rents differ from the starting estimate. Review the rent guide.",
    );
  });
  it("uses only achieved rents when enough exist and caps a rental adjustment", () => {
    const rows = ads([700, 720, 710, 700, 710, 720]).map((c) => ({
      ...c,
      status: "leased" as const,
      ageDays: 9,
    }));
    const out = evaluate(rent([...rows, ad]), "lease", at, anchor);
    expect(out.local?.pool).toHaveLength(6);
    expect(out.candidate).toBe(510);
    expect(out.weight).toBeCloseTo(0.1);
  });
  it("caps the sales adjustment and flags an extreme disagreement", () => {
    const m = sale(sales([800000, 820000, 810000, 830000, 840000, 805000]));
    const out = evaluate(m, "sale", at, { ...anchor, value: 500000 });
    expect(out.candidate).toBeCloseTo(550000);
    expect(out.disagreement).toBe(true);
    expect(out.review).toContain(
      "Recent sales differ from the starting estimate. Review the sale price guide.",
    );
    expect(out.weight).toBeCloseTo(1 / 3);
    expect(
      evaluate(m, "sale", at, {
        ...anchor,
        value: 500000,
        confidence: "medium",
      }).weight,
    ).toBeCloseTo(0.4);
  });
  it("keeps provider and model names out of the review messages", () => {
    const messages = [
      ...evaluate(rent([ad]), "lease", at).review,
      ...evaluate(rent(ads([200, 300, 850, 1500, 1700])), "lease", at, anchor)
        .review,
      ...evaluate(sale(sales([800000, 810000, 820000])), "sale", at, {
        ...anchor,
        value: 500000,
      }).review,
    ];
    expect(messages.join(" ")).not.toMatch(
      /\b(?:domain|avm|rapidapi|apify)\b/i,
    );
  });
  it("limits the effect of a single extreme sale", () => {
    const m = sale(sales([500000, 500000, 500000, 500000, 500000, 5000000]));
    expect(localEstimate(m)?.value).toBeLessThan(510000);
  });
  it("never invents a price from thin data, low confidence or stale estimates", () => {
    expect(localEstimate(rent([ad]))).toBeUndefined();
    for (const date of [undefined, "2026-09-01", "2027-01-01", "bad"])
      expect(usableAnchor({ ...anchor, date }, at)).toBeUndefined();
    const out = evaluate(rent([ad]), "lease", at, {
      ...anchor,
      confidence: "low",
    });
    expect(out.review).toHaveLength(2);
    expect(out.candidate).toBeUndefined();
    expect(out.shortlist).toHaveLength(1);
  });
});

it("matches a duplex to semi-detached sales without including detached houses", () => {
  const rows = [sold, { ...sold, address: "22B Cowper St", propertyType: "duplex/semi-detached" }, { ...sold, address: "23 Cowper St", propertyType: "House" }];
  const result = rankEvidence({ ...home, address: "22A Cowper St", propertyType: "Semi-Detached" }, rows, "sale", at);
  expect(result.matches.map(m => m.row.address)).toEqual(["22B Cowper St"]);
});
