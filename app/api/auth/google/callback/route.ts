import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import {
  exchangeGoogleAuthCode,
  verifyBloggerConnection,
} from "@/lib/blogger";

const OAUTH_STATE_COOKIE = "ai_beyond_oauth_state";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(request: NextRequest) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { searchParams } = request.nextUrl;
  const errorParam = searchParams.get("error");
  if (errorParam) {
    return NextResponse.redirect(
      new URL(`/?oauthError=${encodeURIComponent(errorParam)}`, request.url)
    );
  }

  const code = searchParams.get("code")?.trim();
  const state = searchParams.get("state")?.trim();
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      new URL("/?oauthError=invalid_oauth_state", request.url)
    );
  }

  const origin = request.nextUrl.origin;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${origin}/api/auth/google/callback`;

  try {
    const { refreshToken, hasRefreshToken } = await exchangeGoogleAuthCode(
      code,
      redirectUri
    );
    const verification = await verifyBloggerConnection();

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Blogger Connected — Quant Post</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:#f8fafc; color:#0f172a; margin:0; padding:32px 16px; display:flex; justify-content:center; align-items:center; min-height:100dvh; }
    .card { max-width:560px; width:100%; background:#ffffff; border:1px solid #e2e8f0; border-radius:16px; padding:32px; box-shadow:0 10px 30px rgba(15,23,42,0.06); }
    .badge { display:inline-block; background:#eff6ff; color:#1d4ed8; font-weight:600; font-size:13px; padding:6px 12px; border-radius:999px; margin-bottom:16px; }
    h1 { margin:0 0 8px; font-size:22px; }
    p { color:#475569; line-height:1.6; margin:0 0 16px; font-size:15px; }
    .token-box { background:#f1f5f9; border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:12px; word-break:break-all; color:#0f172a; margin-bottom:16px; }
    .btn { display:inline-block; background:#2563eb; color:#ffffff; text-decoration:none; font-weight:600; padding:12px 20px; border-radius:10px; font-size:14px; }
    .btn:hover { background:#1d4ed8; }
    .warn { background:#fffbeb; border:1px solid #fde68a; color:#92400e; padding:12px 14px; border-radius:10px; font-size:13px; margin-bottom:16px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${verification.connected ? "Blogger API v3 Connected" : "Authorization Completed"}</div>
    <h1>${escapeHtml(verification.blogName ? `Connected to ${verification.blogName}` : "Google OAuth Complete")}</h1>
    <p>${
      verification.connected
        ? `Your dashboard is now authorized to publish AI Tools &amp; AI news articles to <strong>${escapeHtml(verification.blogName ?? "Quant Post")}</strong>.`
        : `OAuth succeeded, but blog verification returned: ${escapeHtml(verification.error ?? "Check BLOGGER_BLOG_ID.")}`
    }</p>
    ${
      refreshToken
        ? `<p><strong>Optional for Vercel Deployment:</strong> Copy this <code>GOOGLE_REFRESH_TOKEN</code> into your Vercel Environment Variables so it persists permanently across deployments:</p>
           <div class="token-box">${escapeHtml(refreshToken)}</div>`
        : hasRefreshToken
          ? `<p>Your existing refresh token remains active.</p>`
          : `<div class="warn">Google did not return a new refresh token. Revoke app access in Google Account Security and reconnect if publishing fails later.</div>`
    }
    <a class="btn" href="/">Return to Quant Post Dashboard</a>
  </div>
</body>
</html>`;

    const response = new NextResponse(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
    response.cookies.set(OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "OAuth exchange failed";
    return NextResponse.redirect(
      new URL(`/?oauthError=${encodeURIComponent(message)}`, request.url)
    );
  }
}
