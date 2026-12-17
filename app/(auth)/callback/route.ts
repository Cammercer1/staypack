import { safeAuthRedirect } from "@/lib/auth/redirectPath";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Keep the verified session and invitation cookies on the browser's original host.
function resume(path: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeAuthRedirect(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return resume(next);
    }
  }

  return resume(`/login?next=${encodeURIComponent(next)}`);
}
