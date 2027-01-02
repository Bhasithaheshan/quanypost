import type {
  ArticleContentType,
  ArticleFaqItem,
  FinancialKeyMetric,
  NewsCategory,
} from "./types";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function stripAutoRichResultBlocks(bodyHtml: string): string {
  return bodyHtml
    .replace(
      /<div[^>]*data-quantpost-key-metrics=["']true["'][^>]*>[\s\S]*?<\/div>\s*/gi,
      ""
    )
    .replace(
      /<section[^>]*data-quantpost-faq=["']true["'][^>]*>[\s\S]*?<\/section>\s*/gi,
      ""
    )
    .trim();
}

export function stripAutoKeyMetricsBlock(bodyHtml: string): string {
  return bodyHtml
    .replace(
      /<div[^>]*data-quantpost-key-metrics=["']true["'][^>]*>[\s\S]*?<\/div>\s*/gi,
      ""
    )
    .trim();
}

export function stripAutoFaqBlock(bodyHtml: string): string {
  return bodyHtml
    .replace(
      /<section[^>]*data-quantpost-faq=["']true["'][^>]*>[\s\S]*?<\/section>\s*/gi,
      ""
    )
    .trim();
}

/**
 * Inserts or refreshes a responsive Financial Key-Metrics / Key Facts snapshot card
 * near the top of the article (after the second lead paragraph) for stronger reader
 * scannability and Google Discover / AdSense engagement.
 */
export function ensureKeyMetricsBoxHtml(
  rawBodyHtml: string,
  keyMetrics: FinancialKeyMetric[] = [],
  newsCategory?: ArticleContentType | NewsCategory
): string {
  const cleaned = stripAutoKeyMetricsBlock(rawBodyHtml);
  const validMetrics = keyMetrics
    .map((m) => ({
      label: m.label?.trim() || "",
      value: m.value?.trim() || "",
      note: m.note?.trim() || "",
    }))
    .filter((m) => m.label && m.value)
    .slice(0, 6);

  if (validMetrics.length < 2) {
    return cleaned;
  }

  const isFinancial = newsCategory === "financial-news";
  const headingTitle = isFinancial
    ? "Key Market &amp; Financial Snapshot"
    : "Key Facts at a Glance";

  const cards = validMetrics
    .map((m) => {
      const noteLine = m.note
        ? `<div style="margin-top:3px;font-size:12px;color:#475569;line-height:1.4;">${escapeHtml(m.note)}</div>`
        : "";
      return [
        `<div style="flex:1 1 200px;min-width:170px;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;">`,
        `  <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;">${escapeHtml(m.label)}</div>`,
        `  <div style="margin-top:4px;font-size:17px;font-weight:800;color:#0f172a;line-height:1.25;">${escapeHtml(m.value)}</div>`,
        noteLine ? `  ${noteLine}` : "",
        `</div>`,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const metricsBlock = [
    `<div data-quantpost-key-metrics="true" style="margin:24px 0 28px 0;padding:18px;border:1px solid #cbd5e1;border-top:4px solid ${
      isFinancial ? "#0284c7" : "#2563eb"
    };background:#f8fafc;border-radius:12px;">`,
    `  <h3 style="margin:0 0 12px 0;font-size:15px;font-weight:800;color:#0f172a;letter-spacing:0.01em;">${headingTitle}</h3>`,
    `  <div style="display:flex;flex-wrap:wrap;gap:12px;">`,
    cards,
    `  </div>`,
    `</div>`,
  ].join("\n");

  // Place cleanly after the 2nd lead paragraph, or before the first <h2>
  const pMatches = [...cleaned.matchAll(/<\/p>/gi)];
  if (pMatches.length >= 2 && pMatches[1].index !== undefined) {
    const insertAt = pMatches[1].index + pMatches[1][0].length;
    return (
      cleaned.slice(0, insertAt).trimEnd() +
      "\n\n" +
      metricsBlock +
      "\n\n" +
      cleaned.slice(insertAt).trimStart()
    );
  }

  const firstH2 = cleaned.match(/<h2\b/i);
  if (firstH2 && firstH2.index !== undefined) {
    return (
      cleaned.slice(0, firstH2.index).trimEnd() +
      "\n\n" +
      metricsBlock +
      "\n\n" +
      cleaned.slice(firstH2.index).trimStart()
    );
  }

  return `${metricsBlock}\n\n${cleaned}`;
}

/**
 * Inserts or refreshes an accessible Frequently Asked Questions section backed by
 * verifiable article facts, positioned before Related Reading / Disclaimer / Sources.
 */
export function ensureFaqSectionHtml(
  rawBodyHtml: string,
  faqItems: ArticleFaqItem[] = []
): string {
  const cleaned = stripAutoFaqBlock(rawBodyHtml);
  const validFaqs = faqItems
    .map((f) => ({
      question: f.question?.trim() || "",
      answer: f.answer?.trim() || "",
    }))
    .filter((f) => f.question.length >= 8 && f.answer.length >= 20)
    .slice(0, 5);

  if (validFaqs.length < 2) {
    return cleaned;
  }

  const itemsHtml = validFaqs
    .map((item) =>
      [
        `<div style="margin:0 0 14px 0;padding:14px 16px;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;">`,
        `  <h3 style="margin:0 0 6px 0;font-size:16px;font-weight:700;color:#0f172a;">${escapeHtml(item.question)}</h3>`,
        `  <p style="margin:0;color:#334155;font-size:15px;line-height:1.65;">${escapeHtml(item.answer)}</p>`,
        `</div>`,
      ].join("\n")
    )
    .join("\n");

  const faqSection = [
    `<section data-quantpost-faq="true" style="margin:28px 0;padding:20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">`,
    `  <h2 style="margin:0 0 14px 0;font-size:20px;font-weight:800;color:#0f172a;">Frequently Asked Questions</h2>`,
    itemsHtml,
    `</section>`,
  ].join("\n");

  // Place cleanly before Related Reading, Financial Disclaimer, or Sources & References
  const internalMatch = cleaned.match(
    /<div[^>]*data-quantpost-internal-links=["']true["'][^>]*>/i
  );
  const disclaimerMatch = cleaned.match(
    /<p[^>]*>\s*<em[^>]*>\s*<strong[^>]*>\s*Financial Risk Disclaimer:/i
  );
  const sourcesMatch = cleaned.match(
    /<h2[^>]*>\s*(?:Sources|References)[^<]*<\/h2>/i
  );

  const insertionIndex =
    internalMatch?.index ?? disclaimerMatch?.index ?? sourcesMatch?.index;

  if (insertionIndex !== undefined) {
    return (
      cleaned.slice(0, insertionIndex).trimEnd() +
      "\n\n" +
      faqSection +
      "\n\n" +
      cleaned.slice(insertionIndex).trimStart()
    );
  }

  return `${cleaned}\n\n${faqSection}`;
}

/**
 * Generates Google Search Rich Results JSON-LD (`NewsArticle` / `TechArticle` + `FAQPage`)
 * safely escaped for embedding inside Blogger posts.
 */
export function buildRichResultsJsonLdScript(params: {
  headline: string;
  description: string;
  featuredImageUrl?: string;
  bloggerUrl?: string;
  datePublished?: string;
  dateModified?: string;
  keywords?: string[];
  articleSection?: string;
  contentType?: ArticleContentType;
  newsCategory?: NewsCategory;
  faqItems?: ArticleFaqItem[];
}): string {
  const {
    headline,
    description,
    featuredImageUrl,
    bloggerUrl,
    datePublished,
    dateModified,
    keywords = [],
    articleSection,
    contentType,
    newsCategory,
    faqItems = [],
  } = params;

  if (!headline.trim()) return "";

  const isTool = !newsCategory && (!contentType || contentType === "ai-tools");
  const articleType = isTool ? "TechArticle" : "NewsArticle";
  const nowIso = new Date().toISOString();

  const articleNode: Record<string, unknown> = {
    "@type": articleType,
    headline: headline.trim().slice(0, 110),
    description: description.trim(),
    datePublished: datePublished || nowIso,
    dateModified: dateModified || datePublished || nowIso,
    inLanguage: "en",
    isAccessibleForFree: true,
    author: {
      "@type": "Organization",
      name: "Quant Post Editorial Team",
    },
    publisher: {
      "@type": "Organization",
      name: "AI & Beyond — Quant Post",
    },
  };

  if (featuredImageUrl && /^https?:\/\//i.test(featuredImageUrl)) {
    articleNode.image = [featuredImageUrl];
  }
  if (bloggerUrl && /^https?:\/\//i.test(bloggerUrl)) {
    articleNode.mainEntityOfPage = {
      "@type": "WebPage",
      "@id": bloggerUrl,
    };
    articleNode.url = bloggerUrl;
  }
  if (articleSection) {
    articleNode.articleSection = articleSection;
  }
  const cleanKeywords = keywords.map((k) => k.trim()).filter(Boolean).slice(0, 8);
  if (cleanKeywords.length > 0) {
    articleNode.keywords = cleanKeywords.join(", ");
  }

  const graph: Array<Record<string, unknown>> = [articleNode];

  const validFaqs = faqItems
    .map((f) => ({
      question: f.question?.trim() || "",
      answer: f.answer?.trim() || "",
    }))
    .filter((f) => f.question.length >= 8 && f.answer.length >= 20)
    .slice(0, 5);

  if (validFaqs.length >= 2) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: validFaqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    });
  }

  const serialized = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": graph,
  }).replace(/</g, "\\u003c");

  return `<script type="application/ld+json">${serialized}</script>`;
}
