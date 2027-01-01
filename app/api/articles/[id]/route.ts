import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import {
  buildBloggerArticleHtml,
  ensureYouTubeSectionInBody,
} from "@/lib/html-builder";
import { evaluateArticleQuality } from "@/lib/quality-review";
import { deleteArticle, getArticle, saveArticle } from "@/lib/storage";
import {
  normalizeBloggerLabels,
  resolveBloggerLabelRequirements,
  resolveNewsCategory,
  updateArticleSchema,
} from "@/lib/validation";

type ParamsContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: ParamsContext) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const article = await getArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }
  return NextResponse.json({ article });
}

export async function PATCH(request: NextRequest, { params }: ParamsContext) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const existing = await getArticle(id);
  if (!existing) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateArticleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid article fields." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const cleanBodyHtml = ensureYouTubeSectionInBody(
    data.bodyHtml,
    existing.toolName,
    existing.youtubeVideoId
  );
  const labelReqs = resolveBloggerLabelRequirements(existing);
  const labels = normalizeBloggerLabels(
    data.labels,
    labelReqs.primaryLabel,
    labelReqs.requiredLabels
  );

  const featuredImageUrl =
    data.featuredImageUrl !== undefined
      ? data.featuredImageUrl
      : existing.featuredImageUrl;

  const updatedSeo = {
    ...existing.seo,
    seoTitle: data.seoTitle,
    metaDescription: data.metaDescription,
    urlSlug: data.urlSlug,
    primaryKeyword: data.primaryKeyword,
    secondaryKeywords: data.secondaryKeywords,
    labels,
    imageAltText: data.imageAltText,
  };

  const bloggerHtml = buildBloggerArticleHtml({
    bodyHtml: cleanBodyHtml,
    toolName: existing.toolName,
    youtubeVideoId: existing.youtubeVideoId,
    featuredImageUrl,
    imageAltText: data.imageAltText,
  });

  const qualityReview = evaluateArticleQuality({
    topicOrHeadline: existing.toolName,
    bodyHtml: cleanBodyHtml,
    seo: updatedSeo,
    sources: existing.sources,
    featuredImageUrl,
    imagePrompt: existing.imagePrompt,
    contentType: existing.contentType,
    newsCategory: resolveNewsCategory(existing) ?? undefined,
    newsSubcategory: existing.newsSubcategory,
  });

  const nextStatus =
    existing.status === "published" || existing.status === "blogger_draft"
      ? existing.status
      : qualityReview.verdict === "needs_review"
        ? "needs_review"
        : featuredImageUrl
          ? "ready"
          : "draft";

  const updated = await saveArticle({
    ...existing,
    featuredImageUrl,
    errorMessage: featuredImageUrl ? undefined : existing.errorMessage,
    status: nextStatus,
    qualityReview,
    seo: updatedSeo,
    bodyHtml: cleanBodyHtml,
    bloggerHtml,
    updatedAt: new Date().toISOString(),
  });

  return NextResponse.json({ article: updated });
}

export async function DELETE(_request: NextRequest, { params }: ParamsContext) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const deleted = await deleteArticle(id);
  if (!deleted) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
