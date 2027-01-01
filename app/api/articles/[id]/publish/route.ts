import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { isBloggerInvalidGrantError, publishPostToBlogger } from "@/lib/blogger";
import { generateBlueskyPostText } from "@/lib/gemini";
import { buildBloggerArticleHtml } from "@/lib/html-builder";
import { evaluateArticleQuality } from "@/lib/quality-review";
import { getArticle, saveArticle } from "@/lib/storage";
import {
  normalizeBloggerLabels,
  publishArticleSchema,
  resolveBloggerLabelRequirements,
  resolveNewsCategory,
} from "@/lib/validation";

export const maxDuration = 60;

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

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = publishArticleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid publish options." },
      { status: 400 }
    );
  }

  const isDraft = parsed.data.mode === "draft";
  const labelReqs = resolveBloggerLabelRequirements(existing);
  const normalizedLabels = normalizeBloggerLabels(
    existing.seo.labels,
    labelReqs.primaryLabel,
    labelReqs.requiredLabels
  );
  const updatedSeo = {
    ...existing.seo,
    labels: normalizedLabels,
  };
  const qualityReview = evaluateArticleQuality({
    topicOrHeadline: existing.toolName,
    bodyHtml: existing.bodyHtml,
    seo: updatedSeo,
    sources: existing.sources,
    featuredImageUrl: existing.featuredImageUrl,
    imagePrompt: existing.imagePrompt,
    contentType: existing.contentType,
    newsCategory: resolveNewsCategory(existing) ?? undefined,
    newsSubcategory: existing.newsSubcategory,
  });

  if (
    !isDraft &&
    qualityReview.verdict === "needs_review" &&
    !parsed.data.confirmHumanReview
  ) {
    const flaggedRecord = await saveArticle({
      ...existing,
      seo: updatedSeo,
      status: existing.bloggerPostId ? existing.status : "needs_review",
      qualityReview,
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json(
      {
        code: "NEEDS_HUMAN_REVIEW",
        error: `Article is marked NEEDS REVIEW: ${
          qualityReview.flags[0] || "Critical editorial checks require your review."
        } Confirm human review in the Publish dialog or fix the flagged items first.`,
        article: flaggedRecord,
      },
      { status: 422 }
    );
  }

  const finalHtml = buildBloggerArticleHtml({
    bodyHtml: existing.bodyHtml,
    toolName: existing.toolName,
    youtubeVideoId: existing.youtubeVideoId,
    featuredImageUrl: existing.featuredImageUrl,
    imageAltText: existing.seo.imageAltText,
  });

  try {
    const result = await publishPostToBlogger({
      title: existing.seo.seoTitle,
      content: finalHtml,
      labels: normalizedLabels,
      mandatoryLabel: labelReqs.primaryLabel,
      requiredLabels: labelReqs.requiredLabels,
      isDraft,
      existingPostId: existing.bloggerPostId,
      wasPreviouslyDraft: existing.status === "blogger_draft",
    });

    const now = new Date().toISOString();
    const baseUpdated = {
      ...existing,
      seo: {
        ...existing.seo,
        labels: normalizedLabels,
      },
      bloggerHtml: finalHtml,
      bloggerPostId: result.postId,
      bloggerUrl: result.url,
      status: result.status,
      errorMessage: undefined,
      publishedAt: result.status === "published" ? now : existing.publishedAt,
      updatedAt: now,
    };

    // Prepare a US-audience Bluesky promotional hook automatically once live URL is available
    let blueskyPostText = existing.blueskyPostText;
    if (result.status === "published" && result.url && !blueskyPostText) {
      blueskyPostText = await generateBlueskyPostText(baseUpdated);
    }

    const updated = await saveArticle({
      ...baseUpdated,
      qualityReview,
      blueskyPostText,
    });

    return NextResponse.json({ article: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to publish to Blogger.";
    const isAuthExpired =
      isBloggerInvalidGrantError(err) ||
      message.toLowerCase().includes("reconnect blogger");
    await saveArticle({
      ...existing,
      status: existing.bloggerPostId
        ? existing.status
        : isAuthExpired
          ? "ready"
          : "failed",
      errorMessage: message,
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json(
      {
        error: message,
        code: isAuthExpired ? "BLOGGER_INVALID_GRANT" : undefined,
      },
      { status: isAuthExpired ? 401 : 500 }
    );
  }
}
