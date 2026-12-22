import { createHash } from "node:crypto";
import { listRecentBloggerPosts } from "./blogger";
import { isSimilarHeadline, listArticles } from "./storage";
import type { NewsDiscoveryItem } from "./types";

function hashNewsId(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 20);
}

interface FeedSource {
  name: string;
  url: string;
  kind: "rss" | "atom" | "hn";
}

function buildFeedSources(focusQuery: string): FeedSource[] {
  const q = focusQuery.trim()
    ? `${focusQuery.trim()} artificial intelligence`
    : "artificial intelligence OR OpenAI OR Anthropic OR Google AI OR Gemini OR LLM";

  const encoded = encodeURIComponent(`${q} when:2d`);

  return [
    {
      name: "TechCrunch AI",
      url: "https://techcrunch.com/category/artificial-intelligence/feed/",
      kind: "rss",
    },
    {
      name: "The Verge AI",
      url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
      kind: "atom",
    },
    {
      name: "Wired AI",
      url: "https://www.wired.com/feed/tag/ai/latest/rss",
      kind: "rss",
    },
    {
      name: "MIT Tech Review AI",
      url: "https://www.technologyreview.com/topic/artificial-intelligence/feed",
      kind: "rss",
    },
    {
      name: "Google News AI",
      url: `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`,
      kind: "rss",
    },
    {
      name: "Bing News AI",
      url: `https://www.bing.com/news/search?q=${encodeURIComponent(
        focusQuery.trim() ? `${focusQuery.trim()} AI` : "artificial intelligence"
      )}&format=rss`,
      kind: "rss",
    },
    {
      name: "Hacker News AI",
      url: `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
        focusQuery.trim() || "AI"
      )}&tags=story&hitsPerPage=15`,
      kind: "hn",
    },
  ];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripTags(html: string): string {
  return decodeXmlEntities(html)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(re);
  return match ? match[1].trim() : "";
}

function extractAtomLink(block: string): string {
  const altMatch = block.match(
    /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*>/i
  );
  if (altMatch) return decodeXmlEntities(altMatch[1]);
  const hrefMatch = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/i);
  if (hrefMatch) return decodeXmlEntities(hrefMatch[1]);
  return stripTags(extractTag(block, "link"));
}

function parseRssOrAtom(
  xml: string,
  defaultSource: string,
  kind: "rss" | "atom"
): NewsDiscoveryItem[] {
  const items: NewsDiscoveryItem[] = [];
  const itemRegex =
    kind === "atom" ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;

  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const rawTitle = stripTags(extractTag(block, "title"));
    if (!rawTitle) continue;

    const link =
      kind === "atom"
        ? extractAtomLink(block)
        : stripTags(extractTag(block, "link"));
    if (!link || !link.startsWith("http")) continue;

    const pubRaw =
      extractTag(block, "pubDate") ||
      extractTag(block, "published") ||
      extractTag(block, "updated");
    const pubDate = pubRaw ? new Date(stripTags(pubRaw)) : new Date();
    const publishedAt = Number.isNaN(pubDate.getTime())
      ? new Date().toISOString()
      : pubDate.toISOString();

    const descRaw =
      extractTag(block, "description") ||
      extractTag(block, "summary") ||
      extractTag(block, "content");
    const summary = stripTags(descRaw).slice(0, 320);

    let sourceName = defaultSource;
    let headline = rawTitle;
    const sourceTag = stripTags(extractTag(block, "source"));
    if (sourceTag) {
      sourceName = sourceTag;
      const suffix = ` - ${sourceTag}`;
      if (headline.endsWith(suffix)) {
        headline = headline.slice(0, -suffix.length).trim();
      }
    }

    items.push({
      id: hashNewsId(link),
      headline,
      sourceName,
      url: link,
      publishedAt,
      summary: summary || `Latest AI development covered by ${sourceName}.`,
    });
  }

  return items;
}

async function fetchSingleFeed(source: FeedSource): Promise<NewsDiscoveryItem[]> {
  try {
    const res = await fetch(source.url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, application/atom+xml, application/json, text/xml, application/xml",
      },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!res.ok) return [];

    if (source.kind === "hn") {
      const json = (await res.json()) as {
        hits?: Array<{
          objectID: string;
          title?: string;
          url?: string;
          created_at?: string;
          points?: number;
        }>;
      };
      return (json.hits ?? [])
        .filter((h) => h.title && h.url && h.url.startsWith("http") && (h.points ?? 0) >= 8)
        .map((h) => ({
          id: `hn-${h.objectID}`,
          headline: h.title!.trim(),
          sourceName: new URL(h.url!).hostname.replace(/^www\./, ""),
          url: h.url!,
          publishedAt: h.created_at ?? new Date().toISOString(),
          summary: `Trending AI tech discussion (${h.points ?? 0} upvotes on Hacker News).`,
        }));
    }

    const xml = await res.text();
    return parseRssOrAtom(xml, source.name, source.kind);
  } catch {
    return [];
  }
}

/**
 * Fetches live AI news from the last 72 hours across major outlets and
 * removes any story already drafted/published locally or on AI & Beyond Blogger.
 */
export async function discoverLatestAINews(
  focusQuery = ""
): Promise<{ items: NewsDiscoveryItem[]; excludedCount: number }> {
  const sources = buildFeedSources(focusQuery);

  const [feedResults, localArticles, bloggerPosts] = await Promise.all([
    Promise.all(sources.map(fetchSingleFeed)),
    listArticles(),
    listRecentBloggerPosts(40),
  ]);

  const cutoffMs = Date.now() - 1000 * 60 * 60 * 72; // Last 72 hours
  const allRaw = feedResults.flat().filter((item) => {
    const ts = new Date(item.publishedAt).getTime();
    return Number.isNaN(ts) || ts >= cutoffMs;
  });

  // Sort newest first
  allRaw.sort(
    (a, b) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  // Build list of already-covered titles & URLs (local history + live Blogger posts)
  const coveredUrls = new Set<string>();
  const coveredTitles: string[] = [];

  for (const art of localArticles) {
    if (art.sourceUrl) {
      coveredUrls.add(art.sourceUrl.trim().replace(/\/+$/, "").toLowerCase());
    }
    coveredTitles.push(art.toolName, art.seo.seoTitle);
  }

  for (const post of bloggerPosts) {
    if (post.title) coveredTitles.push(post.title);
    if (post.url) {
      coveredUrls.add(post.url.trim().replace(/\/+$/, "").toLowerCase());
    }
  }

  const deduped: NewsDiscoveryItem[] = [];
  let excludedCount = 0;

  for (const item of allRaw) {
    const normUrl = item.url.trim().replace(/\/+$/, "").toLowerCase();

    // Skip if already published/drafted locally or on Blogger
    const alreadyCovered =
      coveredUrls.has(normUrl) ||
      coveredTitles.some((t) => isSimilarHeadline(t, item.headline));
    if (alreadyCovered) {
      excludedCount++;
      continue;
    }

    // Skip duplicates across different RSS feeds for the same story
    const duplicateInFeed = deduped.some(
      (existing) =>
        existing.url.trim().replace(/\/+$/, "").toLowerCase() === normUrl ||
        isSimilarHeadline(existing.headline, item.headline)
    );
    if (duplicateInFeed) continue;

    deduped.push(item);
    if (deduped.length >= 18) break;
  }

  return { items: deduped, excludedCount };
}

/**
 * Fetches readable text context from a news source URL (best-effort) so Gemini
 * writes from real, detailed source facts rather than only a headline.
 */
export async function fetchSourceArticleContext(
  sourceUrl: string
): Promise<{ finalUrl: string; title: string; excerpt: string } | null> {
  if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) return null;

  // Google News RSS URLs perform client-side JS redirects and do not return article body text
  try {
    const parsedHost = new URL(sourceUrl).hostname.toLowerCase();
    if (parsedHost === "news.google.com" || parsedHost.endsWith(".news.google.com")) {
      return null;
    }
  } catch {
    return null;
  }

  try {
    const res = await fetch(sourceUrl, {
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    });

    if (!res.ok) return null;
    const html = await res.text();
    const finalUrl = res.url || sourceUrl;

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawTitle = titleMatch ? stripTags(titleMatch[1]) : "";
    const title = /^google news$/i.test(rawTitle) ? "" : rawTitle;

    const cleaned = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
      .replace(/<nav\b[\s\S]*?<\/nav>/gi, " ")
      .replace(/<footer\b[\s\S]*?<\/footer>/gi, " ");

    const paragraphs: string[] = [];
    const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pRegex.exec(cleaned)) !== null) {
      const text = stripTags(pMatch[1]);
      if (text.length >= 45) {
        paragraphs.push(text);
      }
      if (paragraphs.join(" ").length >= 4500) break;
    }

    const excerpt = paragraphs.join("\n\n").slice(0, 4500);
    if (!excerpt && !title) return null;

    return { finalUrl, title, excerpt };
  } catch {
    return null;
  }
}
