import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { publishPostToBluesky } from "@/lib/bluesky";
import { getArticle, getBlueskyAccount, saveArticle } from "@/lib/storage";
import { postBlueskySchema } from "@/lib/validation";

export const maxDuration = 45;

type ParamsContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: ParamsContext) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const existing = await getArticle(id);
  if (!existing) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  const account = await getBlueskyAccount();
  if (!account) {
    return NextResponse.json(
      {
        error:
          "No Bluesky account connected. Open Accounts in the sidebar and connect your Bluesky handle first.",
      },
      { status: 400 }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = postBlueskySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Bluesky post text." },
      { status: 400 }
    );
  }

  try {
    const result = await publishPostToBluesky({
      account,
      text: parsed.data.text,
      imageUrl: existing.featuredImageUrl || undefined,
      imageAltText: existing.seo.imageAltText,
    });

    const now = new Date().toISOString();
    const updated = await saveArticle({
      ...existing,
      blueskyPostText: parsed.data.text,
      blueskyPostUri: result.uri,
      blueskyPostUrl: result.postUrl,
      blueskyPostedAt: now,
      updatedAt: now,
    });

    return NextResponse.json({ article: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to publish post to Bluesky.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
