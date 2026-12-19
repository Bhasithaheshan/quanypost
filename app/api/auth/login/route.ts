import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  isAuthConfigured,
  verifyDashboardPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  password: z.string().min(1, "Password is required."),
});

export async function POST(request: NextRequest) {
  if (!isAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "DASHBOARD_PASSWORD is not configured on the server. Set DASHBOARD_PASSWORD in your environment variables.",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Password is required." },
      { status: 400 }
    );
  }

  if (!verifyDashboardPassword(parsed.data.password)) {
    return NextResponse.json(
      { error: "Invalid dashboard password. Please try again." },
      { status: 401 }
    );
  }

  const token = await createSessionToken();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
