import { expect, it, vi } from "vitest";
import { POST } from "./route";

const mock = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/storage/bucket", () => ({ assetBucket: () => mock }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ count: 0 }) }) }) }),
    rpc: mock.rpc,
  }),
}));
vi.mock("@/lib/digital-proposals/server", async () => ({
  ...await import("@/lib/digital-proposals/errors"),
  proposalContext: async () => ({
    agency: { id: "office" }, report: { id: "report" }, user: { id: "actor" }, membershipId: "original-grant",
  }),
}));

it("removes a just-uploaded object when access ended during upload", async () => {
  const body = new FormData();
  body.set("file", new File(["%PDF-1.4\n%%EOF\n"], "document.pdf", { type: "application/pdf" }));
  mock.upload.mockResolvedValueOnce({ error: null });
  mock.rpc.mockResolvedValueOnce({ error: { code: "42501" } });
  const response = await POST(new Request("https://office.example.org/api/test", { method: "POST", body }), {
    params: Promise.resolve({ reportId: "report" }),
  });
  expect(response.status).toBe(403);
  expect(mock.rpc).toHaveBeenCalledWith("team_attach_proposal", expect.objectContaining({
    p_actor: "actor", p_member: "original-grant", p_agency: "office", p_report: "report",
  }));
  expect(mock.remove).toHaveBeenCalledWith([mock.upload.mock.calls[0][0]]);
});
