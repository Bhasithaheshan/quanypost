import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import {
  generateArticleAndSeo,
  generateNewsArticleAndSeo,
  researchAINews,
  researchAITool,
} from "@/lib/gemini";
import {
  buildBloggerArticleHtml,
  ensureYouTubeSectionInBody,
} from "@/lib/html-builder";
import {
  applySmartInternalLinksHtml,
  getPublishedInternalLinkCandidates,
} from "@/lib/internal-linking";
import {
  ensureFinancialDisclaimerHtml,
  ensureSourcesSectionHtml,
  evaluateArticleQuality,
} from "@/lib/quality-review";
import {
  ensureFaqSectionHtml,
  ensureKeyMetricsBoxHtml,
} from "@/lib/rich-results";
import { getArticle, saveArticle } from "@/lib/storage";
import {
  normalizeBloggerLabels,
  regenerateArticleSchema,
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

  const parsed = regenerateArticleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  const instructions =
    parsed.data.additionalInstructions !== undefined
      ? parsed.data.additionalInstructions
      : existing.additionalInstructions;

  const resolvedCategory = resolveNewsCategory(existing);
  const isNews = resolvedCategory !== null;
  const labelReqs = resolveBloggerLabelRequirements(existing);

  try {
    const [research, internalLinkCandidates] = await Promise.all([
      existing.researchSummary
        ? Promise.resolve({
            researchBrief: existing.researchSummary,
            sources: existing.sources,
          })
        : isNews
          ? researchAINews({
              headline: existing.toolName,
              newsCategory: resolvedCategory,
              newsSubcategory: existing.newsSubcategory,
              sourceUrl: existing.sourceUrl,
              newsDate: existing.newsDate,
              additionalInstructions: instructions,
            })
          : researchAITool(existing.toolName, instructions),
      getPublishedInternalLinkCandidates({
        headline: existing.seo.seoTitle || existing.toolName,
        category: resolvedCategory ?? existing.contentType,
        labels: existing.seo.labels,
        keywords: [existing.seo.primaryKeyword, ...existing.seo.secondaryKeywords],
        excludeId: existing.id,
        excludeUrl: existing.bloggerUrl,
        maxCandidates: 5,
      }).catch(() => []),
    ]);

    const generated = isNews
      ? await generateNewsArticleAndSeo({
          headline: existing.toolName,
          newsCategory: resolvedCategory,
          newsSubcategory: existing.newsSubcategory,
          youtubeUrl: existing.youtubeUrl,
          additionalInstructions: instructions,
          researchBrief: research.researchBrief,
          sources: research.sources,
          availableInternalLinks: internalLinkCandidates,
        })
      : await generateArticleAndSeo({
          toolName: existing.toolName,
          youtubeUrl: existing.youtubeUrl,
          additionalInstructions: instructions,
          researchBrief: research.researchBrief,
          sources: research.sources,
        });

    const normalizedSeo = {
      ...generated.seo,
      labels: normalizeBloggerLabels(
        generated.seo.labels,
        labelReqs.primaryLabel,
        labelReqs.requiredLabels
      ),
    };

    const bodyWithVideo = ensureYouTubeSectionInBody(
      generated.bodyHtml,
      existing.toolName,
      existing.youtubeVideoId
    );
    const bodyWithMetrics = ensureKeyMetricsBoxHtml(
      bodyWithVideo,
      generated.keyMetrics,
      resolvedCategory ?? existing.contentType
    );
    const bodyWithDisclaimer = ensureFinancialDisclaimerHtml(
      bodyWithMetrics,
      resolvedCategory ?? existing.contentType
    );
    const bodyWithFaq = ensureFaqSectionHtml(
      bodyWithDisclaimer,
      generated.faqItems
    );
    const bodyWithSources = ensureSourcesSectionHtml(
      bodyWithFaq,
      research.sources
    );
    const { bodyHtml: cleanBodyHtml, appliedLinks: appliedInternalLinks } =
      applySmartInternalLinksHtml(bodyWithSources, internalLinkCandidates);

    const regenedAt = new Date().toISOString();
    const bloggerHtml = buildBloggerArticleHtml({
      bodyHtml: cleanBodyHtml,
      toolName: existing.toolName,
      youtubeVideoId: existing.youtubeVideoId,
      featuredImageUrl: existing.featuredImageUrl,
      imageAltText: normalizedSeo.imageAltText,
      seoTitle: normalizedSeo.seoTitle,
      metaDescription: normalizedSeo.metaDescription,
      keywords: [normalizedSeo.primaryKeyword, ...normalizedSeo.secondaryKeywords],
      articleSection: normalizedSeo.labels[0],
      bloggerUrl: existing.bloggerUrl,
      datePublished: existing.publishedAt ?? existing.createdAt,
      dateModified: regenedAt,
      contentType: existing.contentType,
      newsCategory: resolvedCategory ?? undefined,
      faqItems: generated.faqItems,
    });

    const qualityReview = evaluateArticleQuality({
      topicOrHeadline: existing.toolName,
      bodyHtml: cleanBodyHtml,
      seo: normalizedSeo,
      sources: research.sources,
      featuredImageUrl: existing.featuredImageUrl,
      imagePrompt: generated.imagePrompt,
      contentType: existing.contentType,
      newsCategory: resolvedCategory ?? undefined,
      newsSubcategory: existing.newsSubcategory,
      uncertaintyFlags: generated.uncertaintyFlags,
    });

    const nextStatus =
      existing.status === "published"
        ? "published"
        : qualityReview.verdict === "needs_review"
          ? "needs_review"
          : existing.featuredImageUrl
            ? "ready"
            : "draft";

    const updated = await saveArticle({
      ...existing,
      additionalInstructions: instructions,
      seo: normalizedSeo,
      imagePrompt: generated.imagePrompt,
      bodyHtml: cleanBodyHtml,
      bloggerHtml,
      sources: research.sources,
      appliedInternalLinks,
      faqItems: generated.faqItems,
      keyMetrics: generated.keyMetrics,
      researchSummary: research.researchBrief,
      status: nextStatus,
      qualityReview,
      errorMessage: existing.featuredImageUrl ? undefined : existing.errorMessage,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ article: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to regenerate article.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
