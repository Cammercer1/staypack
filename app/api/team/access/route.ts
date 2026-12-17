import { getAuthContext, getAgencyMembership } from "@/lib/auth/requireUser";
import { privateJson } from "@/lib/str-appraisals/api";

export async function GET() {
  const { user } = await getAuthContext();
  if (!user) return privateJson({}, 401);
  const member = await getAgencyMembership(user.id);
  if (!member) return privateJson({}, 403);
  return privateJson({ accessKey: `${member.membershipId}:${member.role}` });
}
