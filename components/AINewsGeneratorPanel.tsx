"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bitcoin,
  Bot,
  Coins,
  ExternalLink,
  Flag,
  Globe,
  Landmark,
  Loader2,
  Newspaper,
  Search,
  Sparkles,
  Tag,
  TrendingUp,
  Video,
} from "lucide-react";
import { extractYouTubeVideoId } from "@/lib/youtube";
import type {
  FinancialSubcategory,
  NewsCategory,
  NewsDiscoveryItem,
  RegionSubcategory,
} from "@/lib/types";
import { resolveBloggerLabelRequirements } from "@/lib/validation";
import type { DuplicateMatch } from "./ArticleGeneratorForm";

interface AINewsGeneratorPanelProps {
  isGenerating: boolean;
  duplicates: DuplicateMatch[];
  coveredHeadlines: string[];
  onGenerateNews: (values: {
    newsCategory: NewsCategory;
    newsSubcategory: string;
    headline: string;
    sourceUrl: string;
    sourceName?: string;
    sourceSummary?: string;
    newsDate: string;
    youtubeUrl: string;
    additionalInstructions: string;
    allowDuplicate: boolean;
  }) => void;
  onSelectExisting: (id: string) => void;
  onDismissDuplicates: () => void;
}

interface DiscoveryBucket {
  items: NewsDiscoveryItem[];
  excludedCount: number;
  hasSearched: boolean;
}

const CATEGORY_CARDS: Array<{
  id: NewsCategory;
  title: string;
  subtitle: string;
  placeholder: string;
  headlinePlaceholder: string;
  instructionsPlaceholder: string;
}> = [
  {
    id: "ai-news",
    title: "AI News",
    subtitle: "OpenAI, Gemini, Claude, Agents & Robotics",
    placeholder: "Topic filter (e.g. OpenAI, Gemini, Agents)",
    headlinePlaceholder:
      "e.g. OpenAI unveils next-generation reasoning model update...",
    instructionsPlaceholder:
      "e.g. Highlight developer API pricing and enterprise rollout timeline.",
  },
  {
    id: "financial-news",
    title: "Financial News",
    subtitle: "Stock Market, Crypto & Forex Developments",
    placeholder: "Filter ticker or market (e.g. NASDAQ, Bitcoin, Fed)",
    headlinePlaceholder:
      "e.g. Federal Reserve holds rates steady as S&P 500 and Bitcoin rally...",
    instructionsPlaceholder:
      "e.g. Focus on market reaction, key price catalysts, and US/UK investor takeaway.",
  },
  {
    id: "usa-uk-news",
    title: "USA / UK News",
    subtitle: "National Breaking, Economy, Policy & Law",
    placeholder: "Filter story (e.g. Congress, Westminster, Treasury)",
    headlinePlaceholder:
      "e.g. US and UK announce joint trade and economic framework...",
    instructionsPlaceholder:
      "e.g. Emphasize official announcements and real-world impact on households.",
  },
];

const FINANCIAL_FILTERS: Array<{
  id: FinancialSubcategory;
  label: string;
}> = [
  { id: "all", label: "All Financial News" },
  { id: "stock-market", label: "Stock Market" },
  { id: "cryptocurrency", label: "Cryptocurrency" },
  { id: "forex", label: "Forex" },
];

const REGION_FILTERS: Array<{
  id: RegionSubcategory;
  label: string;
}> = [
  { id: "both", label: "Both USA & UK News" },
  { id: "usa", label: "USA News" },
  { id: "uk", label: "UK News" },
];

export function AINewsGeneratorPanel({
  isGenerating,
  duplicates,
  coveredHeadlines,
  onGenerateNews,
  onSelectExisting,
  onDismissDuplicates,
}: AINewsGeneratorPanelProps) {
  // Active News Hub Category & Subcategory state
  const [selectedCategory, setSelectedCategory] =
    useState<NewsCategory>("ai-news");
  const [financialSubcategory, setFinancialSubcategory] =
    useState<FinancialSubcategory>("all");
  const [regionSubcategory, setRegionSubcategory] =
    useState<RegionSubcategory>("both");

  // Discovery state cached per category+subcategory key so switching feels instant & clean
  const [focusQuery, setFocusQuery] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const [buckets, setBuckets] = useState<Record<string, DiscoveryBucket>>({});

  // Manual / Custom story form state
  const [headline, setHeadline] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");

  const [headlineError, setHeadlineError] = useState("");
  const [youtubeError, setYoutubeError] = useState("");

  const activeSubcategory =
    selectedCategory === "financial-news"
      ? financialSubcategory
      : selectedCategory === "usa-uk-news"
        ? regionSubcategory
        : "";

  const bucketKey = `${selectedCategory}:${activeSubcategory || "default"}`;
  const currentBucket: DiscoveryBucket = buckets[bucketKey] ?? {
    items: [],
    excludedCount: 0,
    hasSearched: false,
  };

  const activeMeta =
    CATEGORY_CARDS.find((c) => c.id === selectedCategory) ?? CATEGORY_CARDS[0];

  const activeLabelReqs = resolveBloggerLabelRequirements({
    contentType: selectedCategory,
    newsCategory: selectedCategory,
    newsSubcategory: activeSubcategory,
  });

  function resolveEffectiveSubcategoryForItem(item?: NewsDiscoveryItem): string {
    if (selectedCategory === "usa-uk-news") {
      // Preserve explicit USA/UK filter chosen by the user ("usa", "uk", or "both")
      return regionSubcategory;
    }
    if (selectedCategory === "financial-news") {
      if (financialSubcategory !== "all") return financialSubcategory;
      return item?.newsSubcategory || "all";
    }
    return "";
  }

  async function handleDiscover(e?: React.FormEvent) {
    e?.preventDefault();
    setDiscoverError("");
    setDiscovering(true);
    try {
      const res = await fetch("/api/news/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newsCategory: selectedCategory,
          newsSubcategory: activeSubcategory,
          focusQuery: focusQuery.trim(),
        }),
      });
      const data = (await res.json()) as {
        items?: NewsDiscoveryItem[];
        excludedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to fetch today's news.");
      }

      setBuckets((prev) => ({
        ...prev,
        [bucketKey]: {
          items: data.items ?? [],
          excludedCount: data.excludedCount ?? 0,
          hasSearched: true,
        },
      }));
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : "Could not load live news feed."
      );
    } finally {
      setDiscovering(false);
    }
  }

  function handleSelectDiscoveredStory(item: NewsDiscoveryItem) {
    setHeadline(item.headline);
    setSourceUrl(item.url);
    setHeadlineError("");
    onGenerateNews({
      newsCategory: selectedCategory,
      newsSubcategory: resolveEffectiveSubcategoryForItem(item),
      headline: item.headline,
      sourceUrl: item.url,
      sourceName: item.sourceName,
      sourceSummary: item.summary,
      newsDate: item.publishedAt,
      youtubeUrl: youtubeUrl.trim(),
      additionalInstructions: additionalInstructions.trim(),
      allowDuplicate: false,
    });
  }

  function handleManualSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedHeadline = headline.trim();
    const trimmedYoutube = youtubeUrl.trim();

    if (trimmedHeadline.length < 5) {
      setHeadlineError("Enter a news headline or topic (at least 5 characters).");
      document.getElementById("news-headline-input")?.focus();
      return;
    }

    if (trimmedYoutube && !extractYouTubeVideoId(trimmedYoutube)) {
      setYoutubeError("Enter a valid YouTube link or leave it blank.");
      document.getElementById("news-youtube-input")?.focus();
      return;
    }

    onGenerateNews({
      newsCategory: selectedCategory,
      newsSubcategory: activeSubcategory,
      headline: trimmedHeadline,
      sourceUrl: sourceUrl.trim(),
      newsDate: new Date().toISOString(),
      youtubeUrl: trimmedYoutube,
      additionalInstructions: additionalInstructions.trim(),
      allowDuplicate: false,
    });
  }

  const visibleNewsItems = currentBucket.items.filter(
    (item) =>
      !coveredHeadlines.some(
        (h) => h.toLowerCase() === item.headline.toLowerCase()
      )
  );

  return (
    <div className="space-y-6">
      {/* News Hub Category Selector & Live Discovery */}
      <section
        aria-labelledby="discover-news-heading"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors space-y-5"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
            QuantPost News Hub
          </span>
          <h2
            id="discover-news-heading"
            className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1"
          >
            Discover &amp; Write Breaking News
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Select a news desk category below to research fresh stories, craft
            context-aware images, and apply exact Blogger labels automatically.
          </p>
        </div>

        {/* 3 Distinct Category Selection Cards */}
        <div
          role="radiogroup"
          aria-label="News Hub Categories"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
        >
          {CATEGORY_CARDS.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                disabled={isGenerating}
                onClick={() => {
                  setSelectedCategory(cat.id);
                  setDiscoverError("");
                  if (duplicates.length > 0) onDismissDuplicates();
                }}
                className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer disabled:opacity-60 ${
                  isActive
                    ? "border-blue-600 bg-blue-50/80 dark:bg-blue-950/45 shadow-xs ring-1 ring-blue-600/30"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:border-blue-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive
                        ? "bg-blue-600 text-white"
                        : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {cat.id === "ai-news" ? (
                      <Bot className="h-4 w-4" aria-hidden="true" />
                    ) : cat.id === "financial-news" ? (
                      <TrendingUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Landmark className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                  <span
                    className={`text-xs font-bold leading-tight ${
                      isActive
                        ? "text-blue-700 dark:text-blue-300"
                        : "text-slate-900 dark:text-slate-100"
                    }`}
                  >
                    {cat.title}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 leading-snug">
                  {cat.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        {/* Category-Specific Sub-Filter Controls */}
        {selectedCategory === "financial-news" && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2 animate-fade-slide">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              Financial Market Focus
            </p>
            <div className="flex flex-wrap gap-1.5">
              {FINANCIAL_FILTERS.map((opt) => {
                const active = financialSubcategory === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setFinancialSubcategory(opt.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-blue-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-300"
                    }`}
                  >
                    {opt.id === "cryptocurrency" ? (
                      <Bitcoin className="h-3 w-3" aria-hidden="true" />
                    ) : opt.id === "forex" ? (
                      <Coins className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <TrendingUp className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {selectedCategory === "usa-uk-news" && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2 animate-fade-slide">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Flag className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              Region Coverage (Sets Blogger Labels)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {REGION_FILTERS.map((opt) => {
                const active = regionSubcategory === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setRegionSubcategory(opt.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-blue-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-300"
                    }`}
                  >
                    <Globe className="h-3 w-3" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Mandatory Blogger Labels Indicator */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Tag className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>Auto-applied Blogger Primary Labels:</span>
          <span className="inline-flex items-center rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 font-semibold text-blue-700 dark:text-blue-300">
            {activeLabelReqs.primaryLabel}
          </span>
          {activeLabelReqs.requiredLabels.map((lbl) => (
            <span
              key={lbl}
              className="inline-flex items-center rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 font-semibold text-indigo-700 dark:text-indigo-300"
            >
              + {lbl}
            </span>
          ))}
        </div>

        {/* Discovery Search Form */}
        <form onSubmit={handleDiscover} className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
              <Search className="h-4 w-4" aria-hidden="true" />
            </div>
            <input
              type="search"
              value={focusQuery}
              onChange={(e) => setFocusQuery(e.target.value)}
              disabled={discovering || isGenerating}
              placeholder={activeMeta.placeholder}
              aria-label={`Filter today's ${activeMeta.title} by topic`}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={discovering || isGenerating}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer shrink-0"
          >
            {discovering ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Globe className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {discovering
                ? "Scanning News..."
                : `Find Today's ${activeMeta.title}`}
            </span>
          </button>
        </form>

        {discoverError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-3 text-xs text-red-700 dark:text-red-300"
          >
            {discoverError}
          </div>
        )}

        {currentBucket.hasSearched && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Showing{" "}
                <strong className="text-slate-800 dark:text-slate-200">
                  {visibleNewsItems.length}
                </strong>{" "}
                fresh {activeMeta.title} stories
              </span>
              {currentBucket.excludedCount > 0 && (
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium">
                  {currentBucket.excludedCount} already-covered stories hidden
                </span>
              )}
            </div>

            {visibleNewsItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                No fresh stories matched right now. Try clearing the topic filter
                or enter a story manually below.
              </p>
            ) : (
              <ul className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 panel-scroll">
                {visibleNewsItems.map((item, idx) => (
                  <li
                    key={`${item.id}-${idx}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          <span className="font-semibold text-blue-600 dark:text-blue-400">
                            {item.sourceName}
                          </span>
                          {item.categoryHint && (
                            <span className="rounded-full bg-slate-200/70 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                              {item.categoryHint}
                            </span>
                          )}
                          <span>&bull;</span>
                          <time dateTime={item.publishedAt}>
                            {formatNewsAge(item.publishedAt)}
                          </time>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {item.headline}
                        </h3>
                      </div>
                    </div>

                    {item.summary && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {item.summary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <span>Read Source</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>

                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handleSelectDiscoveredStory(item)}
                        className="inline-flex items-center gap-1.5 min-h-[34px] rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Write Article</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Manual / Custom News Story Form */}
      <section
        aria-labelledby="custom-news-heading"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors"
      >
        <h2
          id="custom-news-heading"
          className="text-base font-bold text-slate-900 dark:text-slate-100 mb-1"
        >
          Or Write a Specific {activeMeta.title} Story
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Paste any breaking headline or official announcement link to research
          and turn it into a polished {activeMeta.title} report.
        </p>

        <form onSubmit={handleManualSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="news-headline-input"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              1. News Headline / Topic{" "}
              <span className="text-blue-600 dark:text-blue-400">*</span>
            </label>
            <input
              id="news-headline-input"
              type="text"
              required
              disabled={isGenerating}
              value={headline}
              onChange={(e) => {
                setHeadline(e.target.value);
                if (headlineError) setHeadlineError("");
                if (duplicates.length > 0) onDismissDuplicates();
              }}
              aria-invalid={headlineError ? "true" : "false"}
              placeholder={activeMeta.headlinePlaceholder}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            {headlineError && (
              <p
                role="alert"
                className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{headlineError}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="news-source-url-input"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              2. Source Article / Official URL{" "}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                (Optional)
              </span>
            </label>
            <input
              id="news-source-url-input"
              type="url"
              disabled={isGenerating}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="news-youtube-input"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              3. Related YouTube Video URL{" "}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                (Optional)
              </span>
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                <Video className="h-4 w-4" aria-hidden="true" />
              </div>
              <input
                id="news-youtube-input"
                type="url"
                disabled={isGenerating}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={youtubeUrl}
                onChange={(e) => {
                  setYoutubeUrl(e.target.value);
                  if (youtubeError) setYoutubeError("");
                }}
                aria-invalid={youtubeError ? "true" : "false"}
                placeholder="Optional: https://youtu.be/..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
            {youtubeError && (
              <p
                role="alert"
                className="mt-1.5 flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{youtubeError}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="news-instructions-input"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              4. Additional Angle / Instructions{" "}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                (Optional)
              </span>
            </label>
            <textarea
              id="news-instructions-input"
              rows={2}
              disabled={isGenerating}
              value={additionalInstructions}
              onChange={(e) => setAdditionalInstructions(e.target.value)}
              placeholder={activeMeta.instructionsPlaceholder}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Duplicate Warning */}
          {duplicates.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-4 space-y-3 animate-fade-slide"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                    Already Covered Story Detected
                  </h3>
                  <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                    A matching news article already exists in your history or on
                    your Blogger website.
                  </p>
                </div>
              </div>

              <ul className="space-y-1.5">
                {duplicates.map((dup) => (
                  <li
                    key={dup.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {dup.title}
                    </span>
                    {dup.id.startsWith("blogger-") && dup.bloggerUrl ? (
                      <a
                        href={dup.bloggerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                      >
                        View on Blogger
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectExisting(dup.id)}
                        className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                      >
                        Open Existing
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() =>
                    onGenerateNews({
                      newsCategory: selectedCategory,
                      newsSubcategory: activeSubcategory,
                      headline: headline.trim(),
                      sourceUrl: sourceUrl.trim(),
                      newsDate: new Date().toISOString(),
                      youtubeUrl: youtubeUrl.trim(),
                      additionalInstructions: additionalInstructions.trim(),
                      allowDuplicate: true,
                    })
                  }
                  className="min-h-[40px] rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                >
                  Write Fresh Angle Anyway
                </button>
                <button
                  type="button"
                  onClick={onDismissDuplicates}
                  className="min-h-[40px] rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isGenerating}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {isGenerating
                ? `Writing ${activeMeta.title}...`
                : `Generate ${activeMeta.title} Article`}
            </span>
          </button>
        </form>
      </section>
    </div>
  );
}

function formatNewsAge(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return "Recent";
  const diffHours = Math.max(0, Math.round((Date.now() - ts) / 3_600_000));
  if (diffHours < 1) return "Just now";
  if (diffHours < 24) return `${diffHours}h ago`;
  const days = Math.floor(diffHours / 24);
  return `${days}d ago`;
}
