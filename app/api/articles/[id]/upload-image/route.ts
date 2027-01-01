import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { uploadFeaturedImage } from "@/lib/cloudinary";
import { buildBloggerArticleHtml } from "@/lib/html-builder";
import { evaluateArticleQuality } from "@/lib/quality-review";
import { getArticle, saveArticle } from "@/lib/storage";
import { resolveNewsCategory } from "@/lib/validation";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart form upload." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Please choose an image file to upload." },
      { status: 400 }
    );
  }

  if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return NextResponse.json(
      { error: "Only PNG, JPG, or WEBP images are supported." },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Image file must be between 1 byte and 10 MB." },
      { status: 400 }
    );
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const uploaded = await uploadFeaturedImage({
      buffer,
      slug: existing.seo.urlSlug,
    });

    const bloggerHtml = buildBloggerArticleHtml({
      bodyHtml: existing.bodyHtml,
      toolName: existing.toolName,
      youtubeVideoId: existing.youtubeVideoId,
      featuredImageUrl: uploaded.secureUrl,
      imageAltText: existing.seo.imageAltText,
    });

    const qualityReview = evaluateArticleQuality({
      topicOrHeadline: existing.toolName,
      bodyHtml: existing.bodyHtml,
      seo: existing.seo,
      sources: existing.sources,
      featuredImageUrl: uploaded.secureUrl,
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
          : "ready";

    const updated = await saveArticle({
      ...existing,
      featuredImageUrl: uploaded.secureUrl,
      cloudinaryPublicId: uploaded.publicId,
      bloggerHtml,
      status: nextStatus,
      qualityReview,
      errorMessage: undefined,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({ article: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to upload image to Cloudinary.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
