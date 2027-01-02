import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { generateRichResultsForArticle } from "@/lib/gemini";
import { buildBloggerArticleHtmlFromRecord } from "@/lib/html-builder";
import { evaluateArticleQuality } from "@/lib/quality-review";
import {
  ensureFaqSectionHtml,
  ensureKeyMetricsBoxHtml,
} from "@/lib/rich-results";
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

  try {
    const resolvedCategory = resolveNewsCategory(existing) ?? existing.contentType;
    const { faqItems, keyMetrics } = await generateRichResultsForArticle(existing);

    const bodyWithMetrics = ensureKeyMetricsBoxHtml(
      existing.bodyHtml,
      keyMetrics,
      resolvedCategory
    );
    const bodyWithFaq = ensureFaqSectionHtml(bodyWithMetrics, faqItems);
    const bloggerHtml = buildBloggerArticleHtmlFromRecord(existing, {
      bodyHtml: bodyWithFaq,
      faqItems,
    });

    const qualityReview = evaluateArticleQuality({
      topicOrHeadline: existing.toolName,
      bodyHtml: bodyWithFaq,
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
      bodyHtml: bodyWithFaq,
      bloggerHtml,
      faqItems,
      keyMetrics,
      qualityReview,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      article: updated,
      faqCount: faqItems.length,
      metricsCount: keyMetrics.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate Rich Results FAQ & Key Metrics.",
      },
      { status: 500 }
    );
  }
}
