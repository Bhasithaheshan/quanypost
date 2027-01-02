import { listRecentBloggerPosts } from "./blogger";
import { isSimilarHeadline, listArticles } from "./storage";
import type {
  AppliedInternalLink,
  ArticleContentType,
  NewsCategory,
} from "./types";

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "into",
  "over",
  "after",
  "amid",
  "says",
  "new",
  "how",
  "what",
  "why",
  "when",
  "where",
  "who",
  "will",
  "could",
  "would",
  "should",
  "about",
  "more",
  "than",
  "have",
  "has",
  "had",
  "are",
  "was",
  "were",
  "news",
  "report",
  "analysis",
  "update",
  "quant",
  "post",
]);

function normalizeUrlKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    return `${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractTokens(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(words);
}

function expectedCategoryLabel(
  category?: ArticleContentType | NewsCategory
): string {
  if (category === "financial-news") return "financial news";
  if (category === "usa-uk-news") return "usa news";
  if (category === "ai-tools") return "ai tools";
  return "ai news";
}

/**
 * Fetches live published posts from the Quant Post Blogger site + local published
 * history, deduplicates them, and ranks the best 2–6 internal link targets for
 * the current article topic.
 */
export async function getPublishedInternalLinkCandidates(params: {
  headline: string;
  category?: ArticleContentType | NewsCategory;
  labels?: string[];
  keywords?: string[];
  excludeId?: string;
  excludeUrl?: string;
  maxCandidates?: number;
}): Promise<AppliedInternalLink[]> {
  const {
    headline,
    category,
    labels = [],
    keywords = [],
    excludeId,
    excludeUrl,
    maxCandidates = 5,
  } = params;

  const bloggerTimeout = new Promise<
    Awaited<ReturnType<typeof listRecentBloggerPosts>>
  >((resolve) => setTimeout(() => resolve([]), 3500));

  const [bloggerPosts, localArticles] = await Promise.all([
    Promise.race([
      listRecentBloggerPosts(40, ["live"]).catch(() => []),
      bloggerTimeout,
    ]),
    listArticles().catch(() => []),
  ]);

  const excludeUrlKey = excludeUrl ? normalizeUrlKey(excludeUrl) : "";
  const byUrl = new Map<string, AppliedInternalLink>();

  for (const post of bloggerPosts) {
    if (!post.url || !/^https?:\/\//i.test(post.url) || !post.title.trim()) {
      continue;
    }
    const key = normalizeUrlKey(post.url);
    if (key === excludeUrlKey || isSimilarHeadline(post.title, headline)) {
      continue;
    }
    if (!byUrl.has(key)) {
      byUrl.set(key, {
        title: post.title.trim(),
        url: post.url.trim(),
        labels: post.labels ?? [],
      });
    }
  }

  for (const item of localArticles) {
    if (item.id === excludeId) continue;
    if (item.status !== "published" || !item.bloggerUrl) continue;
    if (!/^https?:\/\//i.test(item.bloggerUrl)) continue;
    const title = item.seo.seoTitle || item.toolName;
    const key = normalizeUrlKey(item.bloggerUrl);
    if (key === excludeUrlKey || isSimilarHeadline(title, headline)) {
      continue;
    }
    if (!byUrl.has(key)) {
      byUrl.set(key, {
        title: title.trim(),
        url: item.bloggerUrl.trim(),
        labels: item.seo.labels ?? [],
      });
    }
  }

  const targetTokens = extractTokens(
    [headline, ...labels, ...keywords].join(" ")
  );
  const targetLabelsLower = new Set(labels.map((l) => l.toLowerCase()));
  const primaryCatLabel = expectedCategoryLabel(category);

  const scored = Array.from(byUrl.values()).map((candidate) => {
    const candidateTokens = extractTokens(
      [candidate.title, ...(candidate.labels ?? [])].join(" ")
    );
    let score = 0;

    for (const token of targetTokens) {
      if (candidateTokens.has(token)) {
        score += 3;
      }
    }

    for (const lbl of candidate.labels ?? []) {
      const lower = lbl.toLowerCase();
      if (targetLabelsLower.has(lower)) {
        score += 2;
      }
      if (
        lower === primaryCatLabel ||
        (category === "usa-uk-news" &&
          (lower === "usa news" || lower === "uk news"))
      ) {
        score += 2;
      }
    }

    return { candidate, score };
  });

  // Prefer topic/category matches; fall back to recent published posts only if few match
  const matched = scored
    .filter((entry) => entry.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCandidates)
    .map((entry) => entry.candidate);

  if (matched.length >= Math.min(2, maxCandidates)) {
    return matched;
  }

  const fallbackPool = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCandidates)
    .map((entry) => entry.candidate);

  return fallbackPool;
}

export function stripAutoInternalLinksBlock(bodyHtml: string): string {
  return bodyHtml
    .replace(
      /<div[^>]*data-quantpost-internal-links=["']true["'][^>]*>[\s\S]*?<\/div>\s*/gi,
      ""
    )
    .trim();
}

export function detectAppliedInternalLinksInHtml(
  bodyHtml: string,
  candidates: AppliedInternalLink[]
): AppliedInternalLink[] {
  const hrefs = [...bodyHtml.matchAll(/href=["']([^"']+)["']/gi)].map((m) =>
    normalizeUrlKey(m[1])
  );
  const hrefSet = new Set(hrefs);
  return candidates.filter((c) => hrefSet.has(normalizeUrlKey(c.url)));
}

/**
 * Ensures each article includes 2–3 relevant internal links to published Quant Post
 * stories—preserving any inline internal links the AI naturally wove into paragraphs
 * and appending a clean "Related Reading on Quant Post" box when fewer than 2 exist.
 */
export function applySmartInternalLinksHtml(
  rawBodyHtml: string,
  candidates: AppliedInternalLink[],
  options?: { forceRefreshBox?: boolean }
): {
  bodyHtml: string;
  appliedLinks: AppliedInternalLink[];
} {
  const withoutOldBox = stripAutoInternalLinksBlock(rawBodyHtml);
  if (candidates.length === 0) {
    return { bodyHtml: withoutOldBox, appliedLinks: [] };
  }

  const inlineLinks = detectAppliedInternalLinksInHtml(withoutOldBox, candidates);
  if (!options?.forceRefreshBox && inlineLinks.length >= 2) {
    return {
      bodyHtml: withoutOldBox,
      appliedLinks: inlineLinks,
    };
  }

  const inlineKeys = new Set(inlineLinks.map((c) => normalizeUrlKey(c.url)));
  const boxCandidates = candidates
    .filter((c) => !inlineKeys.has(normalizeUrlKey(c.url)))
    .slice(0, Math.max(1, 3 - inlineLinks.length));

  if (boxCandidates.length === 0) {
    return {
      bodyHtml: withoutOldBox,
      appliedLinks: inlineLinks,
    };
  }

  const listItems = boxCandidates
    .map(
      (item) =>
        `  <li style="margin:6px 0;"><a href="${escapeHtml(
          item.url
        )}" style="color:#1d4ed8;text-decoration:underline;font-weight:500;">${escapeHtml(
          item.title
        )}</a></li>`
    )
    .join("\n");

  const relatedBlock = [
    `<div data-quantpost-internal-links="true" style="margin:26px 0;padding:18px 20px;border-left:4px solid #2563eb;background:#f8fafc;border-radius:10px;">`,
    `  <h3 style="margin:0 0 10px 0;font-size:16px;font-weight:700;color:#0f172a;">Related Reading on Quant Post</h3>`,
    `  <ul style="margin:0;padding-left:20px;">`,
    listItems,
    `  </ul>`,
    `</div>`,
  ].join("\n");

  // Insert cleanly before Financial Risk Disclaimer or Sources & References if present
  const disclaimerMatch = withoutOldBox.match(
    /<p[^>]*>\s*<em[^>]*>\s*<strong[^>]*>\s*Financial Risk Disclaimer:/i
  );
  const sourcesMatch = withoutOldBox.match(
    /<h2[^>]*>\s*(?:Sources|References)[^<]*<\/h2>/i
  );
  const insertionIndex =
    disclaimerMatch?.index !== undefined
      ? disclaimerMatch.index
      : sourcesMatch?.index;

  const updatedHtml =
    insertionIndex !== undefined
      ? withoutOldBox.slice(0, insertionIndex).trimEnd() +
        "\n\n" +
        relatedBlock +
        "\n\n" +
        withoutOldBox.slice(insertionIndex).trimStart()
      : `${withoutOldBox}\n\n${relatedBlock}`;

  return {
    bodyHtml: updatedHtml,
    appliedLinks: [...inlineLinks, ...boxCandidates],
  };
}
