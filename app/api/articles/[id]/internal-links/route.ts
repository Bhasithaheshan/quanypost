import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { buildBloggerArticleHtml } from "@/lib/html-builder";
import {
  applySmartInternalLinksHtml,
  getPublishedInternalLinkCandidates,
} from "@/lib/internal-linking";
import { evaluateArticleQuality } from "@/lib/quality-review";
import { getArticle, saveArticle } from "@/lib/storage";
import { resolveNewsCategory } from "@/lib/validation";

export const maxDuration = 30;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await getArticle(id);
  if (!existing) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  const candidates = await getPublishedInternalLinkCandidates({
    headline: existing.seo.seoTitle || existing.toolName,
    category: resolveNewsCategory(existing) ?? existing.contentType,
    labels: existing.seo.labels,
    keywords: [existing.seo.primaryKeyword, ...existing.seo.secondaryKeywords],
    excludeId: existing.id,
    excludeUrl: existing.bloggerUrl,
    maxCandidates: 5,
  });

  if (candidates.length === 0) {
    return NextResponse.json(
      {
        error:
          "No live published Blogger posts found yet to link. Publish at least one other post on Quant Post first.",
      },
      { status: 400 }
    );
  }

  const { bodyHtml: linkedBodyHtml, appliedLinks } = applySmartInternalLinksHtml(
    existing.bodyHtml,
    candidates,
    { forceRefreshBox: true }
  );

  const bloggerHtml = buildBloggerArticleHtml({
    bodyHtml: linkedBodyHtml,
    toolName: existing.toolName,
    youtubeVideoId: existing.youtubeVideoId,
    featuredImageUrl: existing.featuredImageUrl,
    imageAltText: existing.seo.imageAltText,
  });

  const qualityReview = evaluateArticleQuality({
    topicOrHeadline: existing.toolName,
    bodyHtml: linkedBodyHtml,
    seo: existing.seo,
    sources: existing.sources,
    featuredImageUrl: existing.featuredImageUrl,
    imagePrompt: existing.imagePrompt,
    contentType: existing.contentType,
    newsCategory: resolveNewsCategory(existing) ?? undefined,
    newsSubcategory: existing.newsSubcategory,
  });

  const updated = await saveArticle({
    ...existing,
    bodyHtml: linkedBodyHtml,
    bloggerHtml,
    appliedInternalLinks: appliedLinks,
    qualityReview,
    updatedAt: new Date().toISOString(),
  });

  return NextResponse.json({
    article: updated,
    addedCount: appliedLinks.length,
    links: appliedLinks,
  });
}
