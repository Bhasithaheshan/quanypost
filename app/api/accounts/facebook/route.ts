import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { verifyFacebookPage } from "@/lib/facebook";
import {
  deleteFacebookPage,
  getFacebookPage,
  saveFacebookPage,
} from "@/lib/storage";
import type { FacebookPagePublic, FacebookPageStored } from "@/lib/types";
import { connectFacebookSchema } from "@/lib/validation";

function toPublic(page: FacebookPageStored): FacebookPagePublic {
  return {
    pageId: page.pageId,
    pageName: page.pageName,
    username: page.username,
    pageUrl: page.pageUrl,
    connectedAt: page.connectedAt,
  };
}

export async function GET() {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const page = await getFacebookPage();
  return NextResponse.json({ page: page ? toPublic(page) : null });
}

export async function POST(request: Request) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = connectFacebookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Facebook Page credentials." },
      { status: 400 }
    );
  }

  try {
    const verified = await verifyFacebookPage({
      pageId: parsed.data.pageId,
      pageAccessToken: parsed.data.pageAccessToken,
    });

    const stored: FacebookPageStored = {
      pageId: verified.pageId,
      pageName: verified.pageName,
      username: verified.username,
      pageUrl: verified.pageUrl,
      connectedAt: new Date().toISOString(),
      pageAccessTokenEncrypted: encryptSecret(parsed.data.pageAccessToken.trim()),
    };

    await saveFacebookPage(stored);
    return NextResponse.json({ page: toPublic(stored) });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to verify Facebook Page credentials.",
      },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await deleteFacebookPage();
  return NextResponse.json({ disconnected: true });
}
