import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { listRecentBloggerPosts } from "@/lib/blogger";
import { uploadFeaturedImage } from "@/lib/cloudinary";
import {
  generateNewsArticleAndSeo,
  researchAINews,
} from "@/lib/gemini";
import { generateEditorialFeaturedImage } from "@/lib/image-generation";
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
import {
  findDuplicateNewsArticles,
  isSimilarHeadline,
  saveArticle,
} from "@/lib/storage";
import type { ArticleRecord, StreamProgressEvent } from "@/lib/types";
import {
  generateNewsSchema,
  normalizeBloggerLabels,
  resolveBloggerLabelRequirements,
} from "@/lib/validation";
import { buildCanonicalYouTubeUrl, extractYouTubeVideoId } from "@/lib/youtube";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = generateNewsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid AI News parameters." },
      { status: 400 }
    );
  }

  const {
    newsCategory,
    newsSubcategory,
    headline,
    sourceUrl,
    sourceName,
    sourceSummary,
    newsDate,
    youtubeUrl,
    additionalInstructions,
    allowDuplicate,
  } = parsed.data;

  const labelReqs = resolveBloggerLabelRequirements({
    contentType: newsCategory,
    newsCategory,
    newsSubcategory,
  });

  const categoryDisplayName =
    newsCategory === "financial-news"
      ? "Financial News"
      : newsCategory === "usa-uk-news"
        ? "USA / UK News"
        : "AI News";

  const videoId = youtubeUrl ? extractYouTubeVideoId(youtubeUrl) ?? "" : "";

  if (!allowDuplicate) {
    const bloggerTimeout = new Promise<Awaited<ReturnType<typeof listRecentBloggerPosts>>>(
      (resolve) => setTimeout(() => resolve([]), 4000)
    );
    const [localDuplicates, bloggerPosts] = await Promise.all([
      findDuplicateNewsArticles(headline, sourceUrl),
      Promise.race([listRecentBloggerPosts(40).catch(() => []), bloggerTimeout]),
    ]);

    const liveBloggerMatches = bloggerPosts
      .filter((p) => isSimilarHeadline(p.title, headline))
      .map((p) => ({
        id: `blogger-${p.id}`,
        toolName: p.title,
        title: p.title,
        status: "published" as const,
        bloggerUrl: p.url,
        createdAt: p.published || new Date().toISOString(),
      }));

    const combinedDuplicates = [
      ...localDuplicates.map((d) => ({
        id: d.id,
        toolName: d.toolName,
        title: d.seo.seoTitle,
        status: d.status,
        bloggerUrl: d.bloggerUrl,
        createdAt: d.createdAt,
      })),
      ...liveBloggerMatches,
    ];

    if (combinedDuplicates.length > 0) {
      return NextResponse.json(
        {
          code: "DUPLICATE_FOUND",
          error: `A similar AI News story ("${headline}") already exists in your history or on your Blogger site.`,
          duplicates: combinedDuplicates,
        },
        { status: 409 }
      );
    }
  }

  const encoder = new TextEncoder();
  const pipelineDeadlineMs = Date.now() + 52_000;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: StreamProgressEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      const id = crypto.randomUUID();
      const canonicalYoutubeUrl = videoId ? buildCanonicalYouTubeUrl(videoId) : "";
      const now = new Date().toISOString();

      try {
        // Stage 1: Deep News Research (+ Smart Internal Link discovery in parallel)
        send({
          type: "progress",
          stage: "researching",
          message: `Researching ${categoryDisplayName} sources and facts for "${headline}"...`,
        });
        const [research, internalLinkCandidates] = await Promise.all([
          researchAINews({
            headline,
            newsCategory,
            newsSubcategory,
            sourceUrl,
            sourceName,
            sourceSummary,
            newsDate,
            additionalInstructions,
          }),
          getPublishedInternalLinkCandidates({
            headline,
            category: newsCategory,
            excludeId: id,
            maxCandidates: 5,
          }).catch(() => []),
        ]);

        // Stage 2: Write Compelling News Article
        send({
          type: "progress",
          stage: "writing",
          message: `Writing reader-ready US/UK ${categoryDisplayName} journalism...`,
        });
        const generated = await generateNewsArticleAndSeo({
          headline,
          newsCategory,
          newsSubcategory,
          youtubeUrl: canonicalYoutubeUrl,
          additionalInstructions,
          researchBrief: research.researchBrief,
          sources: research.sources,
          availableInternalLinks: internalLinkCandidates,
        });

        // Stage 3: SEO Metadata & Category Labels
        send({
          type: "progress",
          stage: "seo",
          message: `Finalizing SEO headline, metadata, and ${labelReqs.primaryLabel} Blogger labels...`,
        });
        const normalizedSeo = {
          ...generated.seo,
          labels: normalizeBloggerLabels(
            generated.seo.labels,
            labelReqs.primaryLabel,
            labelReqs.requiredLabels
          ),
        };

        // Stage 4 & 5: Featured Image Generation + Cloudinary Upload (with graceful fallback)
        let featuredImageUrl = "";
        let cloudinaryPublicId = "";
        let imageWarning: string | undefined;

        send({
          type: "progress",
          stage: "generating_image",
          message: `Generating context-aware 16:9 ${categoryDisplayName} cover image...`,
        });

        try {
          const remainingForImage = pipelineDeadlineMs - Date.now();
          if (remainingForImage < 6000) {
            throw new Error(
              "Saved article text before server time limit; click 'Regenerate Image' to add the cover image."
            );
          }

          const imageResult = await generateEditorialFeaturedImage({
            toolName: headline,
            imagePrompt: generated.imagePrompt,
            newsCategory,
            newsSubcategory,
            timeoutMs: Math.min(20_000, remainingForImage - 3000),
          });

          send({
            type: "progress",
            stage: "uploading_image",
            message: "Uploading featured image to Cloudinary CDN...",
          });

          const uploaded = await uploadFeaturedImage({
            buffer: imageResult.buffer,
            slug: normalizedSeo.urlSlug,
          });
          featuredImageUrl = uploaded.secureUrl;
          cloudinaryPublicId = uploaded.publicId;
        } catch (imgErr) {
          imageWarning =
            imgErr instanceof Error
              ? imgErr.message
              : "Featured image could not be generated.";
        }

        // Stage 6: Prepare Blogger HTML
        send({
          type: "progress",
          stage: "preparing_html",
          message: "Formatting responsive Blogger HTML...",
        });
        const bodyWithVideo = ensureYouTubeSectionInBody(
          generated.bodyHtml,
          headline,
          videoId
        );
        const bodyWithMetrics = ensureKeyMetricsBoxHtml(
          bodyWithVideo,
          generated.keyMetrics,
          newsCategory
        );
        const bodyWithDisclaimer = ensureFinancialDisclaimerHtml(
          bodyWithMetrics,
          newsCategory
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
        const bloggerHtml = buildBloggerArticleHtml({
          bodyHtml: cleanBodyHtml,
          toolName: headline,
          youtubeVideoId: videoId,
          featuredImageUrl,
          imageAltText: normalizedSeo.imageAltText,
          seoTitle: normalizedSeo.seoTitle,
          metaDescription: normalizedSeo.metaDescription,
          keywords: [normalizedSeo.primaryKeyword, ...normalizedSeo.secondaryKeywords],
          articleSection: normalizedSeo.labels[0],
          datePublished: now,
          dateModified: now,
          contentType: newsCategory,
          newsCategory,
          faqItems: generated.faqItems,
        });

        const qualityReview = evaluateArticleQuality({
          topicOrHeadline: headline,
          bodyHtml: cleanBodyHtml,
          seo: normalizedSeo,
          sources: research.sources,
          featuredImageUrl,
          imagePrompt: generated.imagePrompt,
          contentType: newsCategory,
          newsCategory,
          newsSubcategory,
          scrapedSourceExcerpt: research.sourceExcerpt,
          uncertaintyFlags: generated.uncertaintyFlags,
        });

        const initialStatus =
          qualityReview.verdict === "needs_review"
            ? "needs_review"
            : featuredImageUrl
              ? "ready"
              : "draft";

        // Stage 7: Save Draft & Ready for Explicit Approval
        const record: ArticleRecord = {
          id,
          contentType: newsCategory,
          newsCategory,
          newsSubcategory: newsSubcategory || undefined,
          toolName: headline,
          sourceUrl: sourceUrl || research.sources[0]?.url || undefined,
          newsDate: newsDate || now,
          youtubeUrl: canonicalYoutubeUrl,
          youtubeVideoId: videoId,
          additionalInstructions,
          seo: normalizedSeo,
          imagePrompt: generated.imagePrompt,
          featuredImageUrl,
          cloudinaryPublicId,
          bodyHtml: cleanBodyHtml,
          bloggerHtml,
          sources: research.sources,
          appliedInternalLinks,
          faqItems: generated.faqItems,
          keyMetrics: generated.keyMetrics,
          researchSummary: research.researchBrief,
          status: initialStatus,
          qualityReview,
          errorMessage: imageWarning,
          createdAt: now,
          updatedAt: new Date().toISOString(),
        };

        await saveArticle(record);

        const reviewWarning =
          qualityReview.verdict === "needs_review" && qualityReview.flags.length > 0
            ? `Quality Audit flagged NEEDS REVIEW: ${qualityReview.flags[0]}`
            : undefined;
        const combinedWarning = [imageWarning, reviewWarning]
          .filter(Boolean)
          .join(" | ") || undefined;

        send({
          type: "complete",
          stage: "ready",
          warning: combinedWarning,
          message:
            initialStatus === "needs_review"
              ? `${categoryDisplayName} draft saved and marked NEEDS REVIEW. Inspect the Quality Audit before publishing.`
              : imageWarning
                ? `${categoryDisplayName} article & SEO saved as draft. Add or generate an image before publishing.`
                : `${categoryDisplayName} article passed quality checks and is ready for your review.`,
          article: record,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "An unexpected error occurred during AI News generation.";
        send({
          type: "error",
          error: message,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
