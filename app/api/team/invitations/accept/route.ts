import { cookies } from "next/headers";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth/requireUser";
import { createAdminClient } from "@/lib/supabase/admin";
import { privateJson } from "@/lib/str-appraisals/api";
import { forbidden, signedOut, teamError, teamInput, unavailable } from "@/lib/team/api";
import { hashInviteToken } from "@/lib/team/invitations";

export async function POST(request: Request) {
  try {
    const parsed = z
      .strictObject({ id: z.uuid(), revision: z.int().positive() })
      .safeParse(await teamInput(request));
    if (!parsed.success) return forbidden();
    const { user } = await getAuthContext();
    if (!user) return signedOut();
    if (!user.email_confirmed_at) return forbidden();
    const token = (await cookies()).get("sp-invitation")?.value;
    if (!token) return privateJson({ error: "Reopen your latest invitation email." }, 410);
    const { error } = await createAdminClient().rpc("join_team", {
      p_actor: user.id,
      p_hash: hashInviteToken(token),
      p_invitation: parsed.data.id,
      p_revision: parsed.data.revision,
    });
    if (error) return teamError(error);
    const response = privateJson({ success: true });
    response.cookies.delete("sp-invitation");
    return response;
  } catch {
    return unavailable();
  }
}
