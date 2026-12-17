import { NextResponse } from "next/server";

// Exchange the email path for an HttpOnly handoff. No acceptance on GET.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // The server's internal origin may differ from the one that received the cookie.
  const response = new NextResponse(null, { status: 303, headers: { Location: "/join" } });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex");
  const valid = /^[a-zA-Z0-9_-]{43}$/.test(token);
  response.cookies.set("sp-invitation", valid ? token : "", {
    httpOnly: true,
    sameSite: "lax",
    secure: new URL(request.url).protocol === "https:",
    path: "/",
    maxAge: valid ? 3600 : 0,
  });
  return response;
}
