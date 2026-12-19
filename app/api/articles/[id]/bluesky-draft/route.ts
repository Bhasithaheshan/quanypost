import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { generateBlueskyPostText } from "@/lib/gemini";
import { getArticle, saveArticle } from "@/lib/storage";

export const maxDuration = 45;

type ParamsContext = { params: Promise<{ id: string }> };

export async function POST(_request: NextRequest, { params }: ParamsContext) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const existing = await getArticle(id);
  if (!existing) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  try {
    const blueskyPostText = await generateBlueskyPostText(existing);
    const updated = await saveArticle({
      ...existing,
      blueskyPostText,
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ article: updated });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to generate Bluesky hook text.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
