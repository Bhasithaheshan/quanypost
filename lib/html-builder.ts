import { buildRichResultsJsonLdScript } from "./rich-results";
import type {
  ArticleContentType,
  ArticleFaqItem,
  ArticleRecord,
  ArticleSEO,
  NewsCategory,
} from "./types";
import { buildResponsiveYouTubeEmbed } from "./youtube";

export const YOUTUBE_EMBED_PLACEHOLDER = "{{YOUTUBE_VIDEO_EMBED}}";

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Sanitizes article HTML to remove unsafe tags/attributes while preserving
 * semantic headings, lists, links, tables, blockquotes, and an optional verified YouTube embed.
 */
export function sanitizeArticleHtml(rawHtml: string, allowedVideoId: string): string {
  let cleaned = rawHtml
    // Strip script, style, object, embed, form, input tags
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<\/?(?:object|embed|form|input|textarea|select|button|meta|link|base)\b[^>]*>/gi, "");

  // Remove inline event handlers (onclick, onerror, onload, etc.)
  cleaned = cleaned.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");

  // Neutralize javascript: or data: URIs in href/src
  cleaned = cleaned.replace(
    /(href|src)\s*=\s*(?:"\s*(?:javascript|data|vbscript):[^"]*"|'\s*(?:javascript|data|vbscript):[^']*')/gi,
    '$1="#"'
  );

  // Replace any foreign iframe with our placeholder (only if an allowed video ID exists) or remove it
  cleaned = cleaned.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, (match) => {
    if (allowedVideoId && match.includes(`youtube.com/embed/${allowedVideoId}`)) {
      return YOUTUBE_EMBED_PLACEHOLDER;
    }
    return "";
  });

  // Remove empty wrapper divs left over from replacing an existing embed wrapper
  cleaned = cleaned.replace(
    /<div\s+class=["']ai-beyond-video-wrapper["'][^>]*>\s*(\{\{YOUTUBE_VIDEO_EMBED\}\})?\s*<\/div>/gi,
    allowedVideoId ? YOUTUBE_EMBED_PLACEHOLDER : ""
  );

  if (!allowedVideoId) {
    cleaned = cleaned.replaceAll(YOUTUBE_EMBED_PLACEHOLDER, "");
  }

  return cleaned.trim();
}

/**
 * Ensures the article body contains the exact YouTube video tutorial section
 * when a YouTube video ID is provided. For AI News without a video, returns
 * sanitized HTML cleanly without adding an empty video section.
 */
export function ensureYouTubeSectionInBody(
  bodyHtml: string,
  topicName: string,
  youtubeVideoId: string
): string {
  const sanitized = sanitizeArticleHtml(bodyHtml, youtubeVideoId);
  if (!youtubeVideoId) {
    return sanitized;
  }

  if (sanitized.includes(YOUTUBE_EMBED_PLACEHOLDER)) {
    return sanitized;
  }

  const videoSection = [
    `<h2>Watch Our Video Tutorial</h2>`,
    `<p>Watch our video walkthrough below to see ${escapeHtmlAttr(topicName)} in action and explore its core workflow step by step.</p>`,
    YOUTUBE_EMBED_PLACEHOLDER,
  ].join("\n");

  // Try inserting right before Final Thoughts / Conclusion if present
  const conclusionMatch = sanitized.match(/<h2[^>]*>\s*(?:Final Thoughts|Conclusion|Summary|What Happens Next)[^<]*<\/h2>/i);
  if (conclusionMatch && conclusionMatch.index !== undefined) {
    return (
      sanitized.slice(0, conclusionMatch.index).trimEnd() +
      "\n\n" +
      videoSection +
      "\n\n" +
      sanitized.slice(conclusionMatch.index).trimStart()
    );
  }

  return `${sanitized}\n\n${videoSection}`;
}

/**
 * Builds the final responsive, self-contained HTML ready to publish to Blogger v3.
 * Uses clean inline styles alongside semantic markup so it renders reliably in
 * Blogger themes on desktop and mobile without touching existing theme CSS.
 */
export function buildBloggerArticleHtml(params: {
  bodyHtml: string;
  toolName: string;
  youtubeVideoId: string;
  featuredImageUrl: string;
  imageAltText: string;
  seoTitle?: string;
  metaDescription?: string;
  keywords?: string[];
  articleSection?: string;
  bloggerUrl?: string;
  datePublished?: string;
  dateModified?: string;
  contentType?: ArticleContentType;
  newsCategory?: NewsCategory;
  faqItems?: ArticleFaqItem[];
}): string {
  const {
    bodyHtml,
    toolName,
    youtubeVideoId,
    featuredImageUrl,
    imageAltText,
    seoTitle,
    metaDescription,
    keywords,
    articleSection,
    bloggerUrl,
    datePublished,
    dateModified,
    contentType,
    newsCategory,
    faqItems,
  } = params;

  const normalizedBody = ensureYouTubeSectionInBody(
    bodyHtml,
    toolName,
    youtubeVideoId
  );

  const bodyWithVideo = youtubeVideoId
    ? normalizedBody.replaceAll(
        YOUTUBE_EMBED_PLACEHOLDER,
        buildResponsiveYouTubeEmbed(youtubeVideoId, toolName)
      )
    : normalizedBody;

  const safeImgUrl = escapeHtmlAttr(featuredImageUrl);
  const safeAlt = escapeHtmlAttr(imageAltText);

  const featuredImageFigure = featuredImageUrl
    ? [
        '<figure style="margin:0 0 28px 0;padding:0;">',
        `  <img src="${safeImgUrl}" alt="${safeAlt}" style="display:block;width:100%;max-width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:12px;box-shadow:0 6px 24px rgba(15,23,42,0.08);" loading="eager" />`,
        "</figure>",
      ].join("\n")
    : "";

  const jsonLdScript = seoTitle
    ? buildRichResultsJsonLdScript({
        headline: seoTitle,
        description: metaDescription || seoTitle,
        featuredImageUrl,
        bloggerUrl,
        datePublished,
        dateModified,
        keywords,
        articleSection,
        contentType,
        newsCategory,
        faqItems,
      })
    : "";

  return [
    jsonLdScript,
    '<article class="ai-beyond-ai-tool-article" style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;line-height:1.75;font-size:17px;max-width:860px;margin:0 auto;">',
    featuredImageFigure,
    bodyWithVideo,
    "</article>",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function buildBloggerArticleHtmlFromRecord(
  article: ArticleRecord,
  overrides?: {
    bodyHtml?: string;
    featuredImageUrl?: string;
    seo?: ArticleSEO;
    faqItems?: ArticleFaqItem[];
    datePublished?: string;
    dateModified?: string;
    bloggerUrl?: string;
  }
): string {
  const seo = overrides?.seo ?? article.seo;
  return buildBloggerArticleHtml({
    bodyHtml: overrides?.bodyHtml ?? article.bodyHtml,
    toolName: article.toolName,
    youtubeVideoId: article.youtubeVideoId,
    featuredImageUrl: overrides?.featuredImageUrl ?? article.featuredImageUrl,
    imageAltText: seo.imageAltText,
    seoTitle: seo.seoTitle,
    metaDescription: seo.metaDescription,
    keywords: [seo.primaryKeyword, ...seo.secondaryKeywords],
    articleSection: seo.labels[0],
    bloggerUrl: overrides?.bloggerUrl ?? article.bloggerUrl,
    datePublished: overrides?.datePublished ?? article.publishedAt ?? article.createdAt,
    dateModified: overrides?.dateModified ?? new Date().toISOString(),
    contentType: article.contentType,
    newsCategory: article.newsCategory,
    faqItems: overrides?.faqItems ?? article.faqItems,
  });
}
