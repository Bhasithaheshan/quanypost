import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { uploadFeaturedImage } from "@/lib/cloudinary";
import { generateEditorialFeaturedImage } from "@/lib/image-generation";
import { buildBloggerArticleHtml } from "@/lib/html-builder";
import { evaluateArticleQuality } from "@/lib/quality-review";
import { getArticle, saveArticle } from "@/lib/storage";
import { regenerateImageSchema, resolveNewsCategory } from "@/lib/validation";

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

  const parsed = regenerateImageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid image prompt." },
      { status: 400 }
    );
  }

  try {
    const resolvedCategory = resolveNewsCategory(existing) ?? undefined;
    const generatedImage = await generateEditorialFeaturedImage({
      toolName: existing.toolName,
      imagePrompt: existing.imagePrompt,
      customPrompt: parsed.data.customPrompt,
      newsCategory: resolvedCategory,
      newsSubcategory: existing.newsSubcategory,
    });

    const uploaded = await uploadFeaturedImage({
      buffer: generatedImage.buffer,
      slug: existing.seo.urlSlug,
    });

    const bloggerHtml = buildBloggerArticleHtml({
      bodyHtml: existing.bodyHtml,
      toolName: existing.toolName,
      youtubeVideoId: existing.youtubeVideoId,
      featuredImageUrl: uploaded.secureUrl,
      imageAltText: existing.seo.imageAltText,
    });

    const nextImagePrompt =
      parsed.data.customPrompt?.trim() || existing.imagePrompt;
    const qualityReview = evaluateArticleQuality({
      topicOrHeadline: existing.toolName,
      bodyHtml: existing.bodyHtml,
      seo: existing.seo,
      sources: existing.sources,
      featuredImageUrl: uploaded.secureUrl,
      imagePrompt: nextImagePrompt,
      contentType: existing.contentType,
      newsCategory: resolvedCategory,
      newsSubcategory: existing.newsSubcategory,
    });

    const nextStatus =
      existing.status === "published" || existing.status === "blogger_draft"
        ? existing.status
        : qualityReview.verdict === "needs_review"
          ? "needs_review"
          : "ready";

    const updated = await saveArticle({
      ...existing,
      featuredImageUrl: uploaded.secureUrl,
      cloudinaryPublicId: uploaded.publicId,
      imagePrompt: nextImagePrompt,
      bloggerHtml,
      status: nextStatus,
      qualityReview,
      errorMessage: undefined,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ article: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to regenerate featured image.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
