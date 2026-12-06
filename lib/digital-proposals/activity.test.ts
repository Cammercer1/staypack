import { expect, it } from "vitest";
import { allowedProposalEvent, proposalEventSchema } from "./activity";
import { BRAND_DEFAULTS } from "./brand";
import { createProposalFixture } from "./fixtures";
import { DEFAULT_PROPOSAL_DRAFT } from "./template";
import type { ProposalSnapshot } from "./workspace";

const event = { id: "00000000-0000-4000-8000-000000000001", session: "00000000-0000-4000-8000-000000000002", kind: "open", target: "proposal" };

it("accepts a rendered version ID while retaining the legacy event shape", () => {
  expect(proposalEventSchema.parse(event).versionId).toBeUndefined();
  expect(proposalEventSchema.parse({ ...event, versionId: event.id }).versionId).toBe(event.id);
});

it("accepts only displayed contact channels using anonymous targets", () => {
  const snapshot: ProposalSnapshot = { version: 1, data: createProposalFixture(), brand: BRAND_DEFAULTS, draft: DEFAULT_PROPOSAL_DRAFT, attachments: [] };
  snapshot.data.agency.email = "office@example.test";
  const contact = { ...proposalEventSchema.parse(event), kind: "action" as const, target: "contact-email" };
  expect(allowedProposalEvent(contact, snapshot)).toBe(true);
  expect(allowedProposalEvent({ ...contact, target: "office@example.test" }, snapshot)).toBe(false);
  snapshot.data.agents = [{ name: "Agent", role: "", phone: "0400000000", email: "", photoUrl: "" }];
  expect(allowedProposalEvent(contact, snapshot)).toBe(false);
  expect(allowedProposalEvent({ ...contact, target: "contact-phone" }, snapshot)).toBe(true);
  const hidden = { ...snapshot, draft: { ...snapshot.draft, pages: snapshot.draft.pages.filter(page => page.kind !== "next_steps") } };
  expect(allowedProposalEvent({ ...contact, target: "contact-phone" }, hidden)).toBe(false);
});

it("rejects malformed rendered version IDs", () => {
  expect(proposalEventSchema.safeParse({ ...event, versionId: "not-a-version" }).success).toBe(false);
});
