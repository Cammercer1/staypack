import { beforeEach, expect, it, vi } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { buildSocialPostsDocument } from "@/lib/collateral/buildSocialPostsDocument";
import { socialSavePayload } from "@/lib/collateral/social/savePayload";
import {
  getSocialPostDesignSize,
  type SocialPostVariantId,
} from "@/lib/collateral/social/formats";
import { applyDocumentLayerUpdate } from "@/lib/collateral/social/variantLayers";
import type { SocialPostsDocumentJson } from "@/lib/collateral/templates/types";
import { PATCH } from "./route";
import { POST } from "./export-png/route";
const mock = vi.hoisted(() => ({
  auth: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  eq: vi.fn(),
  neq: vi.fn(),
}));
vi.mock("@/lib/auth/requireUser", () => ({
  requireCollateralAccess: mock.auth,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/storage/bucket", () => ({
  assetBucket: () => ({
    upload: mock.upload,
    remove: mock.remove,
    getPublicUrl: (path: string) => ({
      data: { publicUrl: "https://test.invalid/" + path },
    }),
  }),
}));
const fixture = createLintRegressionFixtures();
const url = "https://test.invalid";
const ctx = { params: Promise.resolve({ id: fixture.collateral.id }) };
let current: SocialPostsDocumentJson;
let race: boolean;
beforeEach(() => {
  vi.clearAllMocks();
  mock.upload.mockResolvedValue({ error: null });
  race = false;
  current = buildSocialPostsDocument(fixture);
  mock.auth.mockImplementation(() => {
    const collateral = {
      ...fixture.collateral,
      type: "social_posts",
      status: "generated",
      document_json: structuredClone(current),
      updated_at: "2026-01-01",
    };
    let next = current;
    const query = {
      update: (value: { document_json: SocialPostsDocumentJson }) => {
        next = value.document_json;
        return query;
      },
      eq: mock.eq.mockReturnThis(),
      neq: mock.neq.mockReturnThis(),
      select: () => query,
      maybeSingle: async () => {
        if (race) return { data: null, error: null };
        current = next;
        return { data: { ...collateral, document_json: current }, error: null };
      },
    };
    return {
      agency: fixture.agency,
      collateral,
      supabase: { from: () => query },
    };
  });
});

function save(next = current, prev = current) {
  return PATCH(
    new Request(url, {
      method: "PATCH",
      body: JSON.stringify(socialSavePayload(next, prev)),
    }),
    ctx,
  );
}

// Only the container fields checked by the server are needed in this fixture.
function png(id: SocialPostVariantId) {
  const { width, height } = getSocialPostDesignSize(id);
  const bytes = new Uint8Array(16_000);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x89504e47);
  view.setUint32(4, 0x0d0a1a0a);
  view.setUint32(8, 13);
  view.setUint32(12, 0x49484452);
  view.setUint32(16, width);
  view.setUint32(20, height);
  view.setUint32(bytes.length - 8, 0x49454e44);
  return bytes;
}
function send(
  id: SocialPostVariantId,
  bytes = png(id),
  revision = current.revision,
) {
  const body = new FormData();
  body.set("variant", id);
  body.set("png", new Blob([bytes], { type: "image/png" }), "image.png");
  if (revision) body.set("revision", revision);
  return POST(new Request(url, { method: "POST", body }), ctx);
}

it("persists shared event content, records multiple exports and marks older artwork stale after editing", async () => {
  const next = applyDocumentLayerUpdate(
    {
      ...current,
      campaign: {
        kind: "open",
        design: "editorial",
        date: "2099-11-15",
        start: "10:30",
        end: "11:00",
      },
    },
    { features: { ...current.layers.features, enabled: true } },
  );
  expect((await save(next)).status).toBe(200);
  expect(current.campaign).toEqual(next.campaign);
  expect(current.variants.story.layers?.features.enabled).toBe(true);
  const revision = current.revision;
  expect(revision).toBeTruthy();
  expect((await send("square")).status).toBe(200);
  expect((await save({ ...current, active_variant_id: "wide" })).status).toBe(
    200,
  );
  expect(current.revision).toBe(revision);
  expect((await send("story")).status).toBe(200);
  expect(current.exports?.square?.revision).toBe(revision);
  expect(current.exports?.story?.revision).toBe(revision);
  expect(
    (await save({ ...current, campaign: { ...next.campaign!, end: "11:30" } }))
      .status,
  ).toBe(200);
  expect(current.revision).not.toEqual(revision);
  expect(current.exports?.story?.revision).toBe(revision);
  expect(mock.eq).toHaveBeenCalledWith("updated_at", "2026-01-01");
  expect(mock.neq).toHaveBeenCalledWith("status", "archived");
});
it("rejects a stale tab's draft and image before storage", async () => {
  const old = current;
  await save();
  const saved = current;
  expect((await save(old, old)).status).toBe(409);
  expect((await send("square", png("square"), "older")).status).toBe(409);
  expect(mock.upload).not.toHaveBeenCalled();
  expect(current).toBe(saved);
});
it("treats an intervening update as a conflict on either write", async () => {
  race = true;
  expect((await save()).status).toBe(409);
  expect((await send("wide")).status).toBe(409);
  expect(current.exports).toBeUndefined();
  expect(mock.remove).toHaveBeenCalledWith([mock.upload.mock.calls[0][0]]);
});
it("rejects truncated, mismatched and non-PNG uploads before storing them", async () => {
  for (const file of [
    png("wide"),
    png("square").slice(0, -20),
    new Uint8Array(16_000),
    new Uint8Array(45),
  ]) {
    expect((await send("square", file)).status).toBe(400);
  }
  expect(mock.upload).not.toHaveBeenCalled();
});
it("leaves earlier exports intact on upload failures", async () => {
  await send("wide");
  mock.upload.mockResolvedValueOnce({ error: { message: "Unavailable" } });
  expect((await send("story")).status).toBe(400);
  expect(current.exports?.wide?.png_url).toBeTruthy();
  expect(current.exports?.story).toBeUndefined();
});
