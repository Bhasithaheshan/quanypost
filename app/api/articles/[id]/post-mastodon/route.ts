import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { publishPostToMastodon } from "@/lib/mastodon";
import { getArticle, getMastodonAccount, saveArticle } from "@/lib/storage";
import { postMastodonSchema } from "@/lib/validation";

export const maxDuration = 30;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const account = await getMastodonAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Connect your Mastodon account in Accounts first." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const article = await getArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = postMastodonSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Mastodon post text." },
      { status: 400 }
    );
  }

  try {
    const result = await publishPostToMastodon({
      account,
      text: parsed.data.text,
      imageUrl: article.featuredImageUrl,
      imageAltText: article.seo.imageAltText,
    });

    const now = new Date().toISOString();
    const updated = {
      ...article,
      mastodonPostText: parsed.data.text.trim(),
      mastodonPostId: result.id,
      mastodonPostUrl: result.postUrl,
      mastodonPostedAt: now,
      updatedAt: now,
    };

    await saveArticle(updated);
    return NextResponse.json({
      article: updated,
      postId: result.id,
      postUrl: result.postUrl,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to publish post to Mastodon.",
      },
      { status: 500 }
    );
  }
}
