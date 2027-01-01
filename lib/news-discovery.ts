import { createHash } from "node:crypto";
import { listRecentBloggerPosts } from "./blogger";
import { isSimilarHeadline, listArticles } from "./storage";
import type { NewsCategory, NewsDiscoveryItem } from "./types";

function hashNewsId(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 20);
}

interface FeedSource {
  name: string;
  url: string;
  kind: "rss" | "atom" | "hn";
  newsCategory: NewsCategory;
  newsSubcategory?: string;
  categoryHint?: string;
}

function buildAINewsSources(focusQuery: string): FeedSource[] {
  const q = focusQuery.trim()
    ? `${focusQuery.trim()} artificial intelligence`
    : "artificial intelligence OR OpenAI OR Anthropic OR Google AI OR Gemini OR LLM";

  const encoded = encodeURIComponent(`${q} when:2d`);

  return [
    {
      name: "TechCrunch AI",
      url: "https://techcrunch.com/category/artificial-intelligence/feed/",
      kind: "rss",
      newsCategory: "ai-news",
      categoryHint: "AI News",
    },
    {
      name: "The Verge AI",
      url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
      kind: "atom",
      newsCategory: "ai-news",
      categoryHint: "AI News",
    },
    {
      name: "Wired AI",
      url: "https://www.wired.com/feed/tag/ai/latest/rss",
      kind: "rss",
      newsCategory: "ai-news",
      categoryHint: "AI News",
    },
    {
      name: "MIT Tech Review AI",
      url: "https://www.technologyreview.com/topic/artificial-intelligence/feed",
      kind: "rss",
      newsCategory: "ai-news",
      categoryHint: "AI News",
    },
    {
      name: "Google News AI",
      url: `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`,
      kind: "rss",
      newsCategory: "ai-news",
      categoryHint: "AI News",
    },
    {
      name: "Bing News AI",
      url: `https://www.bing.com/news/search?q=${encodeURIComponent(
        focusQuery.trim() ? `${focusQuery.trim()} AI` : "artificial intelligence"
      )}&format=rss`,
      kind: "rss",
      newsCategory: "ai-news",
      categoryHint: "AI News",
    },
    {
      name: "Hacker News AI",
      url: `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
        focusQuery.trim() || "AI"
      )}&tags=story&hitsPerPage=15`,
      kind: "hn",
      newsCategory: "ai-news",
      categoryHint: "AI News",
    },
  ];
}

function buildFinancialNewsSources(
  focusQuery: string,
  subcategory = "all"
): FeedSource[] {
  const sub = subcategory.trim().toLowerCase() || "all";
  const focus = focusQuery.trim();
  const sources: FeedSource[] = [];

  if (sub === "all" || sub === "stock-market") {
    const stockQuery = focus
      ? `${focus} stock market NASDAQ NYSE S&P 500`
      : "US stock market OR NASDAQ OR S&P 500 OR Dow Jones OR Wall Street earnings";
    sources.push(
      {
        name: "CNBC Markets",
        url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839069",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "stock-market",
        categoryHint: "Stock Market",
      },
      {
        name: "MarketWatch Top Stories",
        url: "https://feeds.content.dowjones.io/public/rss/mw_topstories",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "stock-market",
        categoryHint: "Stock Market",
      },
      {
        name: "Yahoo Finance",
        url: "https://finance.yahoo.com/news/rssindex",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "stock-market",
        categoryHint: "Stock Market",
      },
      {
        name: "Google News Stocks",
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(
          `${stockQuery} when:2d`
        )}&hl=en-US&gl=US&ceid=US:en`,
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "stock-market",
        categoryHint: "Stock Market",
      }
    );
  }

  if (sub === "all" || sub === "cryptocurrency") {
    const cryptoQuery = focus
      ? `${focus} cryptocurrency Bitcoin Ethereum`
      : "Bitcoin OR Ethereum OR cryptocurrency OR crypto regulation OR blockchain";
    sources.push(
      {
        name: "CoinDesk",
        url: "https://www.coindesk.com/arc/outboundfeeds/rss/",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "cryptocurrency",
        categoryHint: "Cryptocurrency",
      },
      {
        name: "Cointelegraph",
        url: "https://cointelegraph.com/rss",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "cryptocurrency",
        categoryHint: "Cryptocurrency",
      },
      {
        name: "Decrypt",
        url: "https://decrypt.co/feed",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "cryptocurrency",
        categoryHint: "Cryptocurrency",
      },
      {
        name: "Google News Crypto",
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(
          `${cryptoQuery} when:2d`
        )}&hl=en-US&gl=US&ceid=US:en`,
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "cryptocurrency",
        categoryHint: "Cryptocurrency",
      }
    );
  }

  if (sub === "all" || sub === "forex") {
    const forexQuery = focus
      ? `${focus} forex currency Federal Reserve ECB Bank of England`
      : "forex OR USD EUR GBP JPY OR Federal Reserve interest rates OR ECB OR Bank of England inflation";
    sources.push(
      {
        name: "FXStreet Forex",
        url: "https://www.fxstreet.com/rss/news",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "forex",
        categoryHint: "Forex",
      },
      {
        name: "CNBC Economy & Central Banks",
        url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258",
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "forex",
        categoryHint: "Forex",
      },
      {
        name: "Google News Forex & Rates",
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(
          `${forexQuery} when:2d`
        )}&hl=en-US&gl=US&ceid=US:en`,
        kind: "rss",
        newsCategory: "financial-news",
        newsSubcategory: "forex",
        categoryHint: "Forex",
      }
    );
  }

  sources.push({
    name: "Bing Finance News",
    url: `https://www.bing.com/news/search?q=${encodeURIComponent(
      focus ||
        (sub === "cryptocurrency"
          ? "Bitcoin Ethereum crypto market"
          : sub === "forex"
            ? "forex USD EUR GBP Federal Reserve"
            : "stock market financial news")
    )}&format=rss`,
    kind: "rss",
    newsCategory: "financial-news",
    newsSubcategory: sub,
    categoryHint:
      sub === "cryptocurrency"
        ? "Cryptocurrency"
        : sub === "forex"
          ? "Forex"
          : sub === "stock-market"
            ? "Stock Market"
            : "Financial News",
  });

  return sources;
}

function buildUsaUkNewsSources(
  focusQuery: string,
  subcategory = "both"
): FeedSource[] {
  const region = subcategory.trim().toLowerCase() || "both";
  const focus = focusQuery.trim();
  const sources: FeedSource[] = [];

  if (region === "both" || region === "usa") {
    const usQuery = focus
      ? `${focus} United States national news`
      : "United States breaking national news OR White House OR Congress OR Supreme Court OR US economy";
    sources.push(
      {
        name: "NPR National News",
        url: "https://feeds.npr.org/1003/rss.xml",
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "usa",
        categoryHint: "USA News",
      },
      {
        name: "NYTimes US News",
        url: "https://rss.nytimes.com/services/xml/rss/nyt/US.xml",
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "usa",
        categoryHint: "USA News",
      },
      {
        name: "CBS News US",
        url: "https://www.cbsnews.com/latest/rss/us",
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "usa",
        categoryHint: "USA News",
      },
      {
        name: "Google News USA",
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(
          `${usQuery} when:2d`
        )}&hl=en-US&gl=US&ceid=US:en`,
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "usa",
        categoryHint: "USA News",
      }
    );
  }

  if (region === "both" || region === "uk") {
    const ukQuery = focus
      ? `${focus} UK United Kingdom news`
      : "UK breaking news OR Westminster OR Downing Street OR Bank of England OR British economy";
    sources.push(
      {
        name: "BBC News UK",
        url: "https://feeds.bbci.co.uk/news/uk/rss.xml",
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "uk",
        categoryHint: "UK News",
      },
      {
        name: "The Guardian UK",
        url: "https://www.theguardian.com/uk-news/rss",
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "uk",
        categoryHint: "UK News",
      },
      {
        name: "Sky News UK",
        url: "https://feeds.skynews.com/feeds/rss/uk.xml",
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "uk",
        categoryHint: "UK News",
      },
      {
        name: "Google News UK",
        url: `https://news.google.com/rss/search?q=${encodeURIComponent(
          `${ukQuery} when:2d`
        )}&hl=en-GB&gl=GB&ceid=GB:en`,
        kind: "rss",
        newsCategory: "usa-uk-news",
        newsSubcategory: region === "both" ? "both" : "uk",
        categoryHint: "UK News",
      }
    );
  }

  return sources;
}

function buildFeedSources(params: {
  focusQuery: string;
  newsCategory: NewsCategory;
  newsSubcategory: string;
}): FeedSource[] {
  if (params.newsCategory === "financial-news") {
    return buildFinancialNewsSources(params.focusQuery, params.newsSubcategory);
  }
  if (params.newsCategory === "usa-uk-news") {
    return buildUsaUkNewsSources(params.focusQuery, params.newsSubcategory);
  }
  return buildAINewsSources(params.focusQuery);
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
  source: FeedSource
): NewsDiscoveryItem[] {
  const items: NewsDiscoveryItem[] = [];
  const itemRegex =
    source.kind === "atom"
      ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi
      : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;

  const fallbackTopicLabel =
    source.categoryHint ||
    (source.newsCategory === "financial-news"
      ? "financial market"
      : source.newsCategory === "usa-uk-news"
        ? "national news"
        : "AI");

  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const rawTitle = stripTags(extractTag(block, "title"));
    if (!rawTitle) continue;

    const link =
      source.kind === "atom"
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

    let sourceName = source.name;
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
      summary:
        summary || `Latest ${fallbackTopicLabel} report covered by ${sourceName}.`,
      categoryHint: source.categoryHint,
      newsCategory: source.newsCategory,
      newsSubcategory: source.newsSubcategory,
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
        Accept:
          "application/rss+xml, application/atom+xml, application/json, text/xml, application/xml",
      },
      signal: AbortSignal.timeout(9000),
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
          categoryHint: source.categoryHint,
          newsCategory: source.newsCategory,
          newsSubcategory: source.newsSubcategory,
        }));
    }

    const xml = await res.text();
    return parseRssOrAtom(xml, source);
  } catch {
    return [];
  }
}

const MAX_DISCOVERY_ITEMS = 3;

function scoreFreshness(publishedAt: string): number {
  const ts = new Date(publishedAt).getTime();
  if (Number.isNaN(ts)) return 0;
  const ageHours = Math.max(0, (Date.now() - ts) / 3_600_000);
  if (ageHours <= 3) return 44;
  if (ageHours <= 6) return 38;
  if (ageHours <= 12) return 30;
  if (ageHours <= 24) return 22;
  if (ageHours <= 36) return 14;
  if (ageHours <= 48) return 6;
  return -10;
}

function scoreSourceAuthority(item: NewsDiscoveryItem): number {
  if (item.id.startsWith("hn-")) return 2;
  const src = item.sourceName.toLowerCase();
  const tierOne = [
    "reuters",
    "bloomberg",
    "associated press",
    "ap news",
    "financial times",
    "wall street journal",
    "cnbc",
    "bbc",
    "npr",
    "new york times",
    "nytimes",
    "the guardian",
    "sky news",
    "cbs news",
    "techcrunch",
    "the verge",
    "wired",
    "mit tech",
    "technology review",
    "coindesk",
    "marketwatch",
    "yahoo finance",
    "fxstreet",
    "cointelegraph",
    "decrypt",
  ];
  if (tierOne.some((name) => src.includes(name))) return 24;
  if (src.includes("google news") || src.includes("bing")) return 4;
  return 12;
}

function scoreCategoryRelevance(
  item: NewsDiscoveryItem,
  newsCategory: NewsCategory,
  focusQuery: string
): number {
  const text = `${item.headline} ${item.summary}`.toLowerCase();
  let score = 0;

  if (focusQuery.trim()) {
    const q = focusQuery.trim().toLowerCase();
    if (item.headline.toLowerCase().includes(q)) score += 26;
    else if (text.includes(q)) score += 14;
  }

  // Filter promotional / low-value noise across all categories
  if (
    /\b(promo code|coupon|gift guide|horoscope|wordle|crossword|sponsored|black friday|best deals)\b/i.test(
      text
    )
  ) {
    score -= 45;
  }

  if (newsCategory === "ai-news") {
    if (
      /\b(openai|chatgpt|gpt-?\d|anthropic|claude|gemini|google ai|deepmind|nvidia|meta ai|llama|mistral|xai|grok|copilot|ai agent|agents|reasoning model|robotics|artificial intelligence|llm|ai regulation|ai act|supercomputer|ai chip)\b/i.test(
        item.headline
      )
    ) {
      score += 22;
    } else if (
      /\b(ai|artificial intelligence|machine learning|model|automation)\b/i.test(text)
    ) {
      score += 10;
    } else {
      score -= 15;
    }
    return score;
  }

  if (newsCategory === "financial-news") {
    if (
      /\b(fed|federal reserve|ecb|bank of england|interest rate|inflation|cpi|gdp|jobs report|s&p 500|nasdaq|dow jones|wall street|earnings|bitcoin|btc|ethereum|eth|crypto|sec|etf|forex|usd|eur|gbp|yen|treasury|yield|tariff|ipo)\b/i.test(
        item.headline
      )
    ) {
      score += 22;
    } else if (
      /\b(market|stock|shares|currency|blockchain|economy|investor|central bank)\b/i.test(
        text
      )
    ) {
      score += 10;
    } else {
      score -= 12;
    }
    if (/\b(best credit card|mortgage calculator|personal loan review)\b/i.test(text)) {
      score -= 35;
    }
    return score;
  }

  // usa-uk-news: prioritize major national, policy, economic, legal & breaking affairs over minor local incidents
  if (
    /\b(white house|congress|senate|house|supreme court|president|trump|starmer|downing street|westminster|parliament|uk government|treasury|chancellor|bank of england|federal reserve|economy|tariff|sanctions|election|legislation|court ruling|national security|nhs|defense|trade deal|uk inflation|us inflation|executive order)\b/i.test(
      text
    )
  ) {
    score += 24;
  }
  if (
    /\b(car crash|bus collision|car and bus|road closure|motorway|local council|missing dog|lottery|soap opera|celebrity|strictly come dancing|reality tv|eastenders)\b/i.test(
      text
    )
  ) {
    score -= 32;
  }
  return score;
}

/**
 * Fetches live breaking news from the last 72 hours across the selected News Hub
 * category (AI News, Financial News, or USA / UK News), ranks stories by
 * category priority + breaking consensus + freshness + publisher authority,
 * excludes already-covered stories, and returns the top 3 priority stories.
 */
export async function discoverLatestNews(params?: {
  focusQuery?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
}): Promise<{ items: NewsDiscoveryItem[]; excludedCount: number }> {
  const focusQuery = params?.focusQuery ?? "";
  const newsCategory: NewsCategory = params?.newsCategory ?? "ai-news";
  const newsSubcategory = params?.newsSubcategory ?? "";

  const sources = buildFeedSources({
    focusQuery,
    newsCategory,
    newsSubcategory,
  });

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

  const normalizedFocus = focusQuery.trim().toLowerCase();
  const focusFiltered = normalizedFocus
    ? allRaw.filter((item) => {
        const hay = `${item.headline} ${item.summary} ${item.sourceName}`.toLowerCase();
        return hay.includes(normalizedFocus);
      })
    : allRaw;

  const candidatePool = focusFiltered.length >= 3 ? focusFiltered : allRaw;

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

  // Filter out covered stories and deduplicate across feeds while tracking multi-outlet consensus
  const clustered: Array<{
    item: NewsDiscoveryItem;
    clusterSources: Set<string>;
    score: number;
  }> = [];
  let excludedCount = 0;

  for (const item of candidatePool) {
    const normUrl = item.url.trim().replace(/\/+$/, "").toLowerCase();

    const alreadyCovered =
      coveredUrls.has(normUrl) ||
      coveredTitles.some((t) => isSimilarHeadline(t, item.headline));
    if (alreadyCovered) {
      excludedCount++;
      continue;
    }

    const existingCluster = clustered.find(
      (entry) =>
        entry.item.url.trim().replace(/\/+$/, "").toLowerCase() === normUrl ||
        isSimilarHeadline(entry.item.headline, item.headline)
    );

    if (existingCluster) {
      existingCluster.clusterSources.add(item.sourceName.toLowerCase());
      // Keep whichever version has a stronger primary source or newer timestamp
      if (
        scoreSourceAuthority(item) > scoreSourceAuthority(existingCluster.item) ||
        (scoreSourceAuthority(item) === scoreSourceAuthority(existingCluster.item) &&
          new Date(item.publishedAt).getTime() >
            new Date(existingCluster.item.publishedAt).getTime())
      ) {
        existingCluster.item = item;
      }
      continue;
    }

    clustered.push({
      item,
      clusterSources: new Set([item.sourceName.toLowerCase()]),
      score: 0,
    });
  }

  for (const entry of clustered) {
    const consensusBoost = Math.min(28, Math.max(0, entry.clusterSources.size - 1) * 14);
    entry.score =
      scoreFreshness(entry.item.publishedAt) +
      scoreSourceAuthority(entry.item) +
      scoreCategoryRelevance(entry.item, newsCategory, focusQuery) +
      consensusBoost;
  }

  clustered.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (
      new Date(b.item.publishedAt).getTime() -
      new Date(a.item.publishedAt).getTime()
    );
  });

  // For "All Financial News", prefer variety across sub-markets if available in top candidates
  let selected: NewsDiscoveryItem[] = [];
  if (newsCategory === "financial-news" && (newsSubcategory === "all" || !newsSubcategory)) {
    const seenSubs = new Set<string>();
    for (const entry of clustered) {
      const sub = entry.item.newsSubcategory || "general";
      if (!seenSubs.has(sub)) {
        seenSubs.add(sub);
        selected.push(entry.item);
        if (selected.length >= MAX_DISCOVERY_ITEMS) break;
      }
    }
    if (selected.length < MAX_DISCOVERY_ITEMS) {
      for (const entry of clustered) {
        if (!selected.some((s) => s.id === entry.item.id)) {
          selected.push(entry.item);
          if (selected.length >= MAX_DISCOVERY_ITEMS) break;
        }
      }
    }
  } else {
    selected = clustered.slice(0, MAX_DISCOVERY_ITEMS).map((c) => c.item);
  }

  return { items: selected, excludedCount };
}

export async function discoverLatestAINews(
  focusQuery = ""
): Promise<{ items: NewsDiscoveryItem[]; excludedCount: number }> {
  return discoverLatestNews({ focusQuery, newsCategory: "ai-news" });
}

/**
 * Queries Google News RSS for independent reporting outlets covering the same headline
 * so the research & fact-checking pipeline has multiple verified references even when
 * LLM search grounding returns few links.
 */
export async function fetchSecondaryVerificationSources(
  headline: string,
  primaryUrl = "",
  limit = 4
): Promise<Array<{ title: string; url: string; sourceName: string; summary: string }>> {
  const cleanHeadline = headline
    .replace(/[^\w\s$%.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (!cleanHeadline) return [];

  const normPrimary = primaryUrl.trim().replace(/\/+$/, "").toLowerCase();
  const queryWords = cleanHeadline
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 8)
    .join(" ");
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
    `${queryWords || cleanHeadline} when:7d`
  )}&hl=en-US&gl=US&ceid=US:en`;

  try {
    const res = await fetch(rssUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, text/xml, application/xml",
      },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return [];

    const xml = await res.text();
    const parsed = parseRssOrAtom(xml, {
      name: "Google News",
      url: rssUrl,
      kind: "rss",
      newsCategory: "ai-news",
    });

    const headlineWords = new Set(
      cleanHeadline
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 4)
    );

    const out: Array<{ title: string; url: string; sourceName: string; summary: string }> = [];
    const seenOutlets = new Set<string>();
    const seenUrls = new Set<string>();

    for (const item of parsed) {
      const normUrl = item.url.trim().replace(/\/+$/, "").toLowerCase();
      if (normPrimary && normUrl === normPrimary) continue;
      if (seenUrls.has(normUrl)) continue;

      const candidateWords = item.headline.toLowerCase().split(/\s+/);
      let tokenMatches = 0;
      for (const w of headlineWords) {
        if (candidateWords.some((cw) => cw.includes(w))) tokenMatches++;
      }
      if (!isSimilarHeadline(cleanHeadline, item.headline) && tokenMatches < 2) {
        continue;
      }

      const outletKey = item.sourceName.toLowerCase();
      if (seenOutlets.has(outletKey)) continue;

      seenUrls.add(normUrl);
      seenOutlets.add(outletKey);
      out.push({
        title: `${item.headline} — ${item.sourceName}`,
        url: item.url,
        sourceName: item.sourceName,
        summary: item.summary,
      });
      if (out.length >= limit) break;
    }

    return out;
  } catch {
    return [];
  }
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
      .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, " ")
      .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, " ");

    const paragraphs = [...cleaned.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => stripTags(m[1]))
      .filter((txt) => txt.length >= 45);

    const excerpt = paragraphs.slice(0, 14).join("\n\n").slice(0, 4000);
    if (!excerpt && !title) return null;

    return { finalUrl, title, excerpt };
  } catch {
    return null;
  }
}
