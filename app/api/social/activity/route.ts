import { requireAgency } from "@/lib/auth/requireUser";
import { requestOriginAllowed } from "@/lib/digital-proposals/requestOrigin";
import { socialActivity } from "@/lib/social/activity";
import { privateJson, strApiError } from "@/lib/str-appraisals/api";

export async function POST(request: Request) {
  if (!requestOriginAllowed(request))
    return privateJson({ error: "Request origin not allowed." }, 403);
  try {
    const event = socialActivity.parse(await request.json());
    await requireAgency();
    console.info("social_activity", event);
    return privateJson({ ok: true });
  } catch (error) {
    return strApiError(error);
  }
}
