import { z } from "zod";
import { getAuthContext } from "@/lib/auth/requireUser";
import { getSiteUrl } from "@/lib/env";
import { privateJson } from "@/lib/str-appraisals/api";
import { forbidden, teamInput, unavailable } from "@/lib/team/api";
import { getCurrentInvitation } from "@/lib/team/currentInvitation";
import { signupSchema } from "@/lib/validation/schemas";

const input = z.strictObject({
  id: z.uuid(),
  revision: z.int().positive(),
  password: signupSchema.shape.password,
});

export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await teamInput(request));
    if (!parsed.success) return forbidden();
    const { id, revision, password } = parsed.data;
    const [invite, { supabase, user }] = await Promise.all([getCurrentInvitation(), getAuthContext()]);
    // Another tab can replace the handoff between displaying the form and submitting it.
    if (!invite || invite.id !== id || invite.revision !== revision || user) {
      return privateJson({ error: "Reopen your latest invitation to continue." }, 409);
    }

    // Use normal signup with its verification challenge. Only /accept can grant office access.
    const { data, error } = await supabase.auth.signUp({
      email: invite.email,
      password,
      options: { emailRedirectTo: `${getSiteUrl()}/callback?next=%2Fjoin` },
    });
    if (error) {
      if (error.status === 429) {
        return privateJson({ error: "Please wait a minute before trying again." }, 429);
      }
      if (error.code === "weak_password") {
        return privateJson({ error: "Choose a stronger password and try again." }, 400);
      }
      return privateJson({ error: "Couldn’t create your account. Try again or sign in." }, 400);
    }
    return privateJson({ signedIn: Boolean(data.session) });
  } catch {
    return unavailable();
  }
}
