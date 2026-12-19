import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { buildGoogleAuthUrl, isBloggerEnvConfigured } from "@/lib/blogger";

const OAUTH_STATE_COOKIE = "ai_beyond_oauth_state";

export async function GET(request: NextRequest) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (!isBloggerEnvConfigured()) {
    return NextResponse.json(
      {
        error:
          "Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and BLOGGER_BLOG_ID first.",
      },
      { status: 400 }
    );
  }

  const origin = request.nextUrl.origin;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${origin}/api/auth/google/callback`;

  const stateBytes = new Uint8Array(24);
  crypto.getRandomValues(stateBytes);
  const state = Array.from(stateBytes, (b) => b.toString(16).padStart(2, "0")).join("");

  const authUrl = buildGoogleAuthUrl(redirectUri, state);
  const response = NextResponse.redirect(authUrl);
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });

  return response;
}
