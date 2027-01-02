import { stripAutoInternalLinksBlock } from "./internal-linking";
import { stripAutoRichResultBlocks } from "./rich-results";
import type {
  ArticleContentType,
  ArticleSEO,
  GroundingSource,
  NewsCategory,
  QualityCheckStatus,
  QualityReviewReport,
} from "./types";
import { resolveBloggerLabelRequirements } from "./validation";

function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function buildWordNGrams(text: string, size = 6): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const grams = new Set<string>();
  for (let i = 0; i <= words.length - size; i++) {
    grams.add(words.slice(i, i + size).join(" "));
  }
  return grams;
}

/**
 * Ensures every Financial News article contains an explicit editorial financial
 * risk disclaimer without promising returns or investment advice.
 */
export function ensureFinancialDisclaimerHtml(
  bodyHtml: string,
  newsCategory?: ArticleContentType | NewsCategory
): string {
  if (newsCategory !== "financial-news") return bodyHtml;
  const plain = stripHtmlToPlainText(bodyHtml).toLowerCase();
  if (
    plain.includes("not financial advice") ||
    plain.includes("informational purposes only") ||
    plain.includes("financial disclaimer") ||
    plain.includes("investment advice")
  ) {
    return bodyHtml;
  }

  const disclaimerBlock =
    `<p><em><strong>Financial Risk Disclaimer:</strong> This article is provided strictly for informational and educational purposes and does not constitute financial, investment, tax, or legal advice. Financial markets, equities, currencies, and digital assets carry inherent risk and volatility; always verify live figures independently and consult a qualified financial advisor before making investment decisions.</em></p>`;

  const sourcesMatch = bodyHtml.match(/<h2[^>]*>\s*(?:Sources|References)[^<]*<\/h2>/i);
  if (sourcesMatch && sourcesMatch.index !== undefined) {
    return (
      bodyHtml.slice(0, sourcesMatch.index).trimEnd() +
      "\n\n" +
      disclaimerBlock +
      "\n\n" +
      bodyHtml.slice(sourcesMatch.index).trimStart()
    );
  }

  return `${bodyHtml.trim()}\n\n${disclaimerBlock}`;
}

/**
 * Ensures verified external sources are transparently attributed inside a
 * clean Sources & References section whenever valid source URLs are present.
 */
export function ensureSourcesSectionHtml(
  bodyHtml: string,
  sources: GroundingSource[]
): string {
  const validSources = sources.filter(
    (s) => s.url && /^https?:\/\//i.test(s.url) && !/example\.com/i.test(s.url)
  );
  if (validSources.length === 0) return bodyHtml;

  const hasSourcesHeading =
    /<h[23][^>]*>\s*(?:Sources|References|Sources\s*&amp;\s*References|Sources\s*&\s*References)[^<]*<\/h[23]>/i.test(
      bodyHtml
    );
  const externalLinks = [...bodyHtml.matchAll(/<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>/gi)];

  if (hasSourcesHeading && externalLinks.length >= 1) {
    return bodyHtml;
  }

  const listItems = validSources
    .slice(0, 6)
    .map(
      (s) =>
        `<li><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
          s.title || s.url
        )}</a></li>`
    )
    .join("\n");

  const section = `<h2>Sources &amp; References</h2>\n<ul>\n${listItems}\n</ul>`;
  if (hasSourcesHeading) {
    return bodyHtml;
  }
  return `${bodyHtml.trim()}\n\n${section}`;
}

/**
 * Runs permanent Google AdSense + professional journalism checks across 7 axes
 * and marks critical failures as `needs_review` so they cannot bypass review.
 */
export function evaluateArticleQuality(params: {
  topicOrHeadline: string;
  bodyHtml: string;
  seo: ArticleSEO;
  sources: GroundingSource[];
  featuredImageUrl: string;
  imagePrompt?: string;
  contentType?: ArticleContentType;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  scrapedSourceExcerpt?: string;
  uncertaintyFlags?: string[];
}): QualityReviewReport {
  const {
    topicOrHeadline,
    bodyHtml,
    seo,
    sources,
    featuredImageUrl,
    imagePrompt = "",
    contentType,
    newsCategory,
    newsSubcategory,
    scrapedSourceExcerpt,
    uncertaintyFlags = [],
  } = params;

  const plainText = stripHtmlToPlainText(bodyHtml);
  const wordCount = countWords(plainText);
  const flags: string[] = [];

  // 1. Factual Accuracy
  let factualAccuracy: QualityCheckStatus = "pass";
  if (wordCount < 280) {
    factualAccuracy = "fail";
    flags.push(
      `Article depth is too thin (${wordCount} words); expand verified context and analysis before publishing.`
    );
  } else if (wordCount < 420) {
    factualAccuracy = "warning";
    flags.push(`Article is relatively brief (${wordCount} words).`);
  }

  if (
    /\b(guaranteed returns|guaranteed profit|risk-free profit|100%\s+profit|sure-fire profit|get rich quick)\b/i.test(
      plainText
    )
  ) {
    factualAccuracy = "fail";
    flags.push(
      "Contains prohibited return guarantees or promotional financial promises."
    );
  }

  if (
    /\b(we tested this for \d+|in our hands-on benchmark|after weeks of hands-on testing|i personally tested this tool)\b/i.test(
      plainText
    )
  ) {
    factualAccuracy = "fail";
    flags.push("Contains unverified first-person hands-on testing claims.");
  }

  const cleanedUncertainty = uncertaintyFlags
    .map((f) => f.trim())
    .filter((f) => f.length > 0 && !/^none$/i.test(f));
  if (cleanedUncertainty.length > 0) {
    for (const item of cleanedUncertainty.slice(0, 3)) {
      const isBenignEditorialNote =
        /\b(not yet (?:been )?(?:publicly )?(?:detailed|released|announced|disclosed)|remains (?:speculative|undisclosed|unclear|proprietary)|unreleased|proprietary|pending official implementation|future outlook|variance in (?:secondary|analyst|market)|some sources emphasize|while others focus|differing (?:analyst|source|market) (?:views|emphasis|interpretations|attribution)|mixed attribution)\b/i.test(
          item
        ) &&
        !/\b(false|fabricated|hoax|contradict(?:ory|ing)? (?:primary )?(?:figure|number|date|statistic)|unconfirmed rumor)\b/i.test(
          item
        );
      if (isBenignEditorialNote) {
        if (factualAccuracy === "pass") factualAccuracy = "warning";
        flags.push(`Editorial note (nuance/undisclosed detail): ${item}`);
      } else {
        factualAccuracy = "fail";
        flags.push(`Unverified/developing claim flagged by researcher: ${item}`);
      }
    }
  }

  if (
    (newsCategory === "financial-news" || contentType === "financial-news") &&
    !/\b(disclaimer|not financial advice|informational purposes only)\b/i.test(
      plainText
    )
  ) {
    if (factualAccuracy === "pass") factualAccuracy = "warning";
    flags.push("Financial risk disclaimer could not be verified in body HTML.");
  }

  // 2. Source Reliability & Attribution
  let sourceReliability: QualityCheckStatus = "pass";
  const bodyWithoutAutoBlocks = stripAutoRichResultBlocks(
    stripAutoInternalLinksBlock(bodyHtml)
  );
  const validSources = sources.filter(
    (s) => s.url && /^https?:\/\//i.test(s.url) && !/example\.com/i.test(s.url)
  );
  const hrefMatches = [...bodyWithoutAutoBlocks.matchAll(/href=["']([^"']+)["']/gi)].map(
    (m) => m[1]
  );
  const externalLinks = hrefMatches.filter(
    (u) => /^https?:\/\//i.test(u) && !/example\.com/i.test(u)
  );
  const badLinks = hrefMatches.filter(
    (u) =>
      u === "#" ||
      /example\.com|your-source|placeholder-url/i.test(u)
  );

  if (badLinks.length > 0) {
    sourceReliability = "fail";
    flags.push("Detected placeholder or malformed link URLs in article HTML.");
  } else if (validSources.length === 0 || externalLinks.length === 0) {
    sourceReliability = "fail";
    flags.push("No verified external source links found for attribution.");
  } else if (validSources.length === 1) {
    sourceReliability = "warning";
    flags.push("Only 1 source recorded; verify key claims if developing.");
  }

  // 3. Originality & Editorial Boilerplate Check
  let originality: QualityCheckStatus = "pass";
  const paragraphs = [...bodyWithoutAutoBlocks.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) =>
      stripHtmlToPlainText(m[1])
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, "")
        .trim()
    )
    .filter((p) => p.length >= 60);
  const uniqueParagraphs = new Set(paragraphs);
  if (paragraphs.length - uniqueParagraphs.size >= 1) {
    originality = "fail";
    flags.push("Detected duplicate or repeated paragraphs inside the article.");
  }

  if (
    /\b(you won'?t believe|mind-blowing|shocking secret|1000x|clicks now)\b/i.test(
      seo.seoTitle
    )
  ) {
    originality = "fail";
    flags.push("Headline uses sensationalist clickbait phrasing.");
  }

  if (
    /\b(in today'?s fast-paced|in today'?s rapidly evolving|delve into|rich tapestry|a testament to)\b/i.test(
      plainText
    )
  ) {
    if (originality === "pass") originality = "warning";
    flags.push("Contains generic AI boilerplate phrasing that should be tightened.");
  }

  // 4. Category Relevance
  let categoryRelevance: QualityCheckStatus = "pass";
  const labelReqs = resolveBloggerLabelRequirements({
    contentType,
    newsCategory,
    newsSubcategory,
  });
  const hasMandatory = seo.labels.some(
    (l) => l.toLowerCase() === labelReqs.primaryLabel.toLowerCase()
  );
  if (!hasMandatory) {
    categoryRelevance = "fail";
    flags.push(`Missing mandatory category label "${labelReqs.primaryLabel}".`);
  }

  const combinedText = `${seo.seoTitle} ${plainText}`.toLowerCase();
  if (newsCategory === "financial-news") {
    const hasFinanceSignal =
      /\b(market|stock|crypto|bitcoin|ethereum|forex|currency|dollar|euro|pound|fed|federal reserve|ecb|bank of england|rate|inflation|earnings|investor|economy|trade|trading|sec|etf)\b/i.test(
        combinedText
      );
    if (!hasFinanceSignal) {
      categoryRelevance = "fail";
      flags.push("Article lacks clear Financial News domain context.");
    }
  } else if (newsCategory === "ai-news") {
    const hasAiSignal =
      /\b(ai|artificial intelligence|model|llm|openai|gemini|anthropic|claude|machine learning|neural|agent|robotics|nvidia|compute|chip|algorithm)\b/i.test(
        combinedText
      );
    if (!hasAiSignal) {
      categoryRelevance = "fail";
      flags.push("Article lacks clear AI & Technology domain context.");
    }
  } else if (newsCategory === "usa-uk-news") {
    const hasRegionSignal =
      /\b(us|u\.s\.|united states|american|america|washington|congress|white house|uk|u\.k\.|britain|british|united kingdom|london|westminster|parliament|downing street|economy|government|policy)\b/i.test(
        combinedText
      );
    if (!hasRegionSignal) {
      categoryRelevance = "fail";
      flags.push("Article lacks clear USA / UK national context.");
    }
  }

  const topicKeywords = topicOrHeadline
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  if (topicKeywords.length > 0 && !topicKeywords.some((kw) => combinedText.includes(kw))) {
    categoryRelevance = "fail";
    flags.push("Generated article does not appear to match the target headline or topic.");
  }

  // 5. SEO & Readability
  let seoQuality: QualityCheckStatus = "pass";
  const h2Count = (bodyHtml.match(/<h2\b/gi) ?? []).length;
  if (seo.seoTitle.trim().length < 25 || seo.seoTitle.trim().length > 110) {
    seoQuality = "warning";
    flags.push("SEO title length falls outside recommended 25–110 character range.");
  }
  if (seo.metaDescription.trim().length < 80 || seo.metaDescription.trim().length > 190) {
    seoQuality = "warning";
    flags.push("Meta description length should be 140–160 characters.");
  }
  if (h2Count < 3) {
    seoQuality = "fail";
    flags.push("Article needs at least 3 descriptive H2 sections for readability.");
  }
  if (seo.labels.length < 4 || seo.labels.length > 8) {
    if (seoQuality === "pass") seoQuality = "warning";
    flags.push(
      `Article has ${seo.labels.length} tags/labels (recommended 5–8 focused tags).`
    );
  }
  if (seo.primaryKeyword.trim().length >= 3 && wordCount > 0) {
    const kwRegex = new RegExp(
      seo.primaryKeyword.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "gi"
    );
    const kwCount = (plainText.match(kwRegex) ?? []).length;
    const kwWords = countWords(seo.primaryKeyword);
    const density = (kwCount * kwWords) / wordCount;
    if (density > 0.045 && kwCount > 8) {
      seoQuality = "fail";
      flags.push("Primary keyword repetition exceeds safe density (keyword stuffing risk).");
    }
  }

  // 6. Copyright / Verbatim Overlap Check
  let copyrightRisk: QualityCheckStatus = "pass";
  if (scrapedSourceExcerpt && scrapedSourceExcerpt.trim().length > 120) {
    const sourceGrams = buildWordNGrams(scrapedSourceExcerpt, 6);
    const articleGrams = buildWordNGrams(plainText, 6);
    if (sourceGrams.size >= 10) {
      let overlap = 0;
      for (const g of sourceGrams) {
        if (articleGrams.has(g)) overlap++;
      }
      const ratio = overlap / sourceGrams.size;
      if (ratio > 0.22) {
        copyrightRisk = "fail";
        flags.push(
          `High verbatim phrase overlap (${Math.round(
            ratio * 100
          )}%) with scraped source text; rewrite for full originality.`
        );
      } else if (ratio > 0.12) {
        copyrightRisk = "warning";
        flags.push("Moderate phrasing similarity to source excerpt; verify originality.");
      }
    }
  }

  // 7. Image Relevance & Availability
  let imageRelevance: QualityCheckStatus = "pass";
  if (!featuredImageUrl || !/^https:\/\/.+/i.test(featuredImageUrl)) {
    imageRelevance = "fail";
    flags.push("Featured cover image is missing or not hosted on HTTPS.");
  } else if (seo.imageAltText.trim().length < 10) {
    imageRelevance = "warning";
    flags.push("Image alt text is too brief.");
  }
  if (/glowing brain|random text/i.test(imagePrompt)) {
    if (imageRelevance === "pass") imageRelevance = "warning";
    flags.push("Image prompt contains generic visual cliché terms.");
  }

  const statuses: QualityCheckStatus[] = [
    factualAccuracy,
    sourceReliability,
    originality,
    categoryRelevance,
    seoQuality,
    copyrightRisk,
    imageRelevance,
  ];
  const hasCriticalFail = statuses.includes("fail");

  return {
    verdict: hasCriticalFail ? "needs_review" : "pass",
    factualAccuracy,
    sourceReliability,
    originality,
    categoryRelevance,
    seoQuality,
    copyrightRisk,
    imageRelevance,
    wordCount,
    sourceLinkCount: externalLinks.length,
    flags,
    reviewedAt: new Date().toISOString(),
  };
}
