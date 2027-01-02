import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { uploadFeaturedImage } from "@/lib/cloudinary";
import {
  generateArticleAndSeo,
  researchAITool,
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
import { findDuplicateArticles, saveArticle } from "@/lib/storage";
import type { ArticleRecord, StreamProgressEvent } from "@/lib/types";
import { generateArticleSchema, normalizeBloggerLabels } from "@/lib/validation";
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

  const parsed = generateArticleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input parameters." },
      { status: 400 }
    );
  }

  const { toolName, youtubeUrl, additionalInstructions, allowDuplicate } =
    parsed.data;

  const videoId = extractYouTubeVideoId(youtubeUrl);
  if (!videoId) {
    return NextResponse.json(
      { error: "Unable to extract a valid YouTube Video ID from the URL." },
      { status: 400 }
    );
  }

  if (!allowDuplicate) {
    const duplicates = await findDuplicateArticles(toolName, videoId);
    if (duplicates.length > 0) {
      return NextResponse.json(
        {
          code: "DUPLICATE_FOUND",
          error: `An article for "${toolName}" or this YouTube video already exists in your history.`,
          duplicates: duplicates.map((d) => ({
            id: d.id,
            toolName: d.toolName,
            title: d.seo.seoTitle,
            status: d.status,
            bloggerUrl: d.bloggerUrl,
            createdAt: d.createdAt,
          })),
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
      const canonicalYoutubeUrl = buildCanonicalYouTubeUrl(videoId);
      const now = new Date().toISOString();

      try {
        // Stage 1: Research AI tool
        send({
          type: "progress",
          stage: "researching",
          message: `Researching verified details for ${toolName}...`,
        });
        const research = await researchAITool(toolName, additionalInstructions);

        // Stage 2: Write Blog Article
        send({
          type: "progress",
          stage: "writing",
          message: `Writing structured US/UK English editorial article for ${toolName}...`,
        });
        const generated = await generateArticleAndSeo({
          toolName,
          youtubeUrl: canonicalYoutubeUrl,
          additionalInstructions,
          researchBrief: research.researchBrief,
          sources: research.sources,
        });

        // Stage 3: SEO Metadata & Labels
        send({
          type: "progress",
          stage: "seo",
          message: "Finalizing SEO metadata, keywords, and AI Tools Blogger labels...",
        });
        const normalizedSeo = {
          ...generated.seo,
          labels: normalizeBloggerLabels(generated.seo.labels),
        };

        // Stage 4 & 5: Featured Image Generation + Cloudinary Upload
        // If Gemini Image Generation hits quota (e.g. Free Tier 429), keep the generated article draft
        // and surface a clear warning so the user never loses their article.
        let featuredImageUrl = "";
        let cloudinaryPublicId = "";
        let imageWarning: string | undefined;

        send({
          type: "progress",
          stage: "generating_image",
          message: "Generating 16:9 editorial featured image with Workers AI / Gemini...",
        });

        try {
          const remainingForImage = pipelineDeadlineMs - Date.now();
          if (remainingForImage < 6000) {
            throw new Error(
              "Saved article text before server time limit; click 'Regenerate Image' to add the cover image."
            );
          }

          const imageResult = await generateEditorialFeaturedImage({
            toolName,
            imagePrompt: generated.imagePrompt,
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

        // Stage 6: Prepare Blogger HTML + Embed YouTube Video
        send({
          type: "progress",
          stage: "preparing_html",
          message: "Embedding your YouTube video and building responsive Blogger HTML...",
        });
        const bodyWithVideo = ensureYouTubeSectionInBody(
          generated.bodyHtml,
          toolName,
          videoId
        );
        const internalLinkCandidates = await getPublishedInternalLinkCandidates({
          headline: normalizedSeo.seoTitle || toolName,
          category: "ai-tools",
          labels: normalizedSeo.labels,
          keywords: [normalizedSeo.primaryKeyword, ...normalizedSeo.secondaryKeywords],
          excludeId: id,
          maxCandidates: 4,
        }).catch(() => []);
        const { bodyHtml: cleanBodyHtml, appliedLinks: appliedInternalLinks } =
          applySmartInternalLinksHtml(bodyWithVideo, internalLinkCandidates);
        const bloggerHtml = buildBloggerArticleHtml({
          bodyHtml: cleanBodyHtml,
          toolName,
          youtubeVideoId: videoId,
          featuredImageUrl,
          imageAltText: normalizedSeo.imageAltText,
          seoTitle: normalizedSeo.seoTitle,
          metaDescription: normalizedSeo.metaDescription,
          keywords: [normalizedSeo.primaryKeyword, ...normalizedSeo.secondaryKeywords],
          articleSection: normalizedSeo.labels[0],
          datePublished: now,
          dateModified: now,
          contentType: "ai-tools",
        });

        // Stage 7: Save Draft & Ready for Review (NEVER auto-publish)
        const record: ArticleRecord = {
          id,
          toolName,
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
          researchSummary: research.researchBrief,
          status: featuredImageUrl ? "ready" : "draft",
          errorMessage: imageWarning,
          createdAt: now,
          updatedAt: new Date().toISOString(),
        };

        await saveArticle(record);

        send({
          type: "complete",
          stage: "ready",
          warning: imageWarning,
          message: imageWarning
            ? "Article & SEO saved as draft. Featured image needs attention before publishing."
            : "Article generated and ready for your review.",
          article: record,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "An unexpected error occurred during generation.";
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
