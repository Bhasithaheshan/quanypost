import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { publishPostToFacebookPage } from "@/lib/facebook";
import { getArticle, getFacebookPage, saveArticle } from "@/lib/storage";
import { buildTrackedArticleUrl } from "@/lib/utm";
import { postFacebookSchema } from "@/lib/validation";

export const maxDuration = 30;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const page = await getFacebookPage();
  if (!page) {
    return NextResponse.json(
      { error: "Connect your Facebook Page in Accounts first." },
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

  const parsed = postFacebookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Facebook post text." },
      { status: 400 }
    );
  }

  try {
    const trackedLinkUrl = buildTrackedArticleUrl(article.bloggerUrl, {
      platform: "facebook",
      slug: article.seo.urlSlug,
      category: article.newsCategory ?? article.contentType,
      includeUtm: true,
    });
    const result = await publishPostToFacebookPage({
      page,
      text: parsed.data.text,
      imageUrl: article.featuredImageUrl,
      linkUrl: trackedLinkUrl || article.bloggerUrl,
    });

    const now = new Date().toISOString();
    const updated = {
      ...article,
      facebookPostText: parsed.data.text.trim(),
      facebookPostId: result.id,
      facebookPostUrl: result.postUrl,
      facebookPostedAt: now,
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
            : "Failed to publish post to Facebook Page.",
      },
      { status: 500 }
    );
  }
}
