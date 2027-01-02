import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { getArticle, getTelegramChannel, saveArticle } from "@/lib/storage";
import {
  buildFallbackTelegramText,
  publishPostToTelegramChannel,
} from "@/lib/telegram";
import { buildTrackedArticleUrl } from "@/lib/utm";
import { postTelegramSchema } from "@/lib/validation";

export const maxDuration = 30;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const channel = await getTelegramChannel();
  if (!channel) {
    return NextResponse.json(
      { error: "Connect your Telegram channel in Accounts first." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const article = await getArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  let body: { text?: unknown } = {};
  try {
    body = (await request.json()) as { text?: unknown };
  } catch {
    body = {};
  }

  const textCandidate =
    typeof body.text === "string" && body.text.trim().length > 0
      ? body.text.trim()
      : buildFallbackTelegramText(article);

  const parsed = postTelegramSchema.safeParse({ text: textCandidate });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Telegram post text." },
      { status: 400 }
    );
  }

  try {
    const trackedLinkUrl = buildTrackedArticleUrl(article.bloggerUrl, {
      platform: "telegram",
      slug: article.seo.urlSlug,
      category: article.newsCategory ?? article.contentType,
      includeUtm: true,
    });
    const result = await publishPostToTelegramChannel({
      channel,
      text: parsed.data.text,
      imageUrl: article.featuredImageUrl,
      linkUrl: trackedLinkUrl || article.bloggerUrl,
    });

    const now = new Date().toISOString();
    const updated = {
      ...article,
      telegramPostText: parsed.data.text.trim(),
      telegramMessageId: result.messageId,
      telegramPostUrl: result.postUrl,
      telegramPostedAt: now,
      updatedAt: now,
    };

    await saveArticle(updated);
    return NextResponse.json({
      article: updated,
      messageId: result.messageId,
      postUrl: result.postUrl,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to publish post to Telegram channel.",
      },
      { status: 500 }
    );
  }
}
