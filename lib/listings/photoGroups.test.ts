import { expect, it } from "vitest";
import { groupFloorPlans } from "./photoGroups";
import type { LookupMedia } from "./propertyLookupTypes";

const plan = (url: string, date?: string, current = false): LookupMedia =>
  ({ url, role: "floor_plan", date, current });

it("shows the newest of seven historical plans first without reordering the imported media", () => {
  const plans = [2020, 2024, 2021, 2022, 2026, 2023, 2025].map(year => plan(String(year), year + "-01-01"));
  const media: LookupMedia[] = [...plans, { url: "photo", role: "photo", current: true }];
  const result = groupFloorPlans(media);
  expect(result.first.url).toBe("2026");
  expect(result.remaining.map(item => item.url)).toEqual(["2025", "2024", "2023", "2022", "2021", "2020"]);
  expect(result.allOlder).toBe(true);
  expect(media).toEqual([...plans, { url: "photo", role: "photo", current: true }]);
});

it("prioritises current drawings even when the current listing has no date", () => {
  const current = plan("current", undefined, true);
  const history = plan("sale", "2025-01-01");
  expect(groupFloorPlans([history, current])).toEqual({ first: current, remaining: [history], allOlder: true });
});

it("keeps query-selected sheets on unknown hosts and removes only the exact repeat", () => {
  const first = plan("https://example.org/layout", "2026-05-11");
  const prior = plan(first.url + "?previous", "2023-01-09");
  expect(groupFloorPlans([prior, { ...first, date: "2020-01-01" }, first])).toEqual({
    first, remaining: [prior], allOlder: true,
  });
});

it("does not call tied, undated or additional current plans older versions", () => {
  const first = plan("downstairs", "2025-01-01");
  const second = plan("upstairs", first.date);
  expect(groupFloorPlans([first, second])).toEqual({ first, remaining: [second], allOlder: false });
  expect(groupFloorPlans([first, plan("unknown")]).allOlder).toBe(false);
  expect(groupFloorPlans([{ ...first, current: true }, plan("extra", undefined, true)]).allOlder).toBe(false);
});
