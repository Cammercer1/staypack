// @vitest-environment jsdom
import { expect, it } from "vitest";
import { clearWorkspaceStorage } from "./workspaceStorage";

it("clears editor state across account changes and preserves unrelated public viewer storage", () => {
  for (const key of [
    "staypack:proposal-publication:/appraisals/id",
    "property-import:agency:user:AU",
    "staypacks:new-listing:agency:user:AU",
    "social:last:agency",
    "staypack:rental-confirmation",
    "proposal:public",
    "unrelated",
  ])
    sessionStorage.setItem(key, "fixture");
  clearWorkspaceStorage();
  expect(Object.keys(sessionStorage).sort()).toEqual(["proposal:public", "unrelated"]);
});
