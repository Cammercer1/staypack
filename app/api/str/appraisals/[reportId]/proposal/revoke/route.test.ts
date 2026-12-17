import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ access: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/digital-proposals/server", async importActual => {
  const actual = await importActual<typeof import("@/lib/digital-proposals/server")>();
  return { ProposalError: actual.ProposalError, requireProposalAppraisalAccess: mocks.access };
});
vi.mock("@/lib/digital-proposals/http", () => ({
  proposalRequest: (request: Request) => request.json(),
  proposalApiError: (error: { message: string; status?: number }) => Response.json({ error: error.message }, { status: error.status ?? 400 }),
}));
vi.mock("@/lib/str-appraisals/api", () => ({ privateJson: (body: unknown) => Response.json(body) }));

const agencyId = "00000000-0000-4000-8000-000000000001";
const reportId = "00000000-0000-4000-8000-000000000002";
const versionId = "00000000-0000-4000-8000-000000000003";
const linkId = "00000000-0000-4000-8000-000000000004";
const firstRevokedAt = "2026-10-21T01:00:00Z";
const send = (body: unknown = { versionId, linkId }) => POST(new Request(`https://staypack.app/api/str/appraisals/${reportId}/proposal/revoke`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}), { params: Promise.resolve({ reportId }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ agency: { id: agencyId }, report: { id: reportId }, user:{id:"actor"},membershipId:"membership" });
});

it("binds a stable link to the verified actor and office despite a stale displayed version", async ()=>{
  mocks.rpc.mockResolvedValue({data:firstRevokedAt,error:null});
  const response=await send();
  expect(await response.json()).toEqual({revokedAt:firstRevokedAt});
  expect(mocks.rpc).toHaveBeenCalledWith("team_revoke_proposal",{
    p_actor:"actor",p_member:"membership",p_agency:agencyId,p_report:reportId,p_version:versionId,p_link:linkId,
  });
});

it("supports legacy version-only revocation and simultaneous retries",async()=>{
  mocks.rpc.mockResolvedValue({data:firstRevokedAt,error:null});
  const responses=await Promise.all([send({versionId}),send({versionId})]);
  expect(await Promise.all(responses.map(r=>r.json()))).toEqual([{revokedAt:firstRevokedAt},{revokedAt:firstRevokedAt}]);
  expect(mocks.rpc).toHaveBeenCalledWith("team_revoke_proposal",expect.objectContaining({p_link:null,p_version:versionId}));
});

it.each([["PT404",404],["42501",403],["57014",503]])("reports database failure %s correctly",async(code,status)=>{
  mocks.rpc.mockResolvedValue({data:null,error:{code}});
  expect((await send()).status).toBe(status);
});
it("rejects a client-supplied actor",async()=>{
  expect((await send({versionId,actor:"another"})).status).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
