"use client";

import { useState } from "react";
import {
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
} from "lucide-react";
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
  placeholder: string;
}> = [
  {
    id: "ai-news",
    title: "AI News",
    placeholder: "Topic filter (e.g. OpenAI, Gemini, Agents)",
  },
  {
    id: "financial-news",
    title: "Financial News",
    placeholder: "Filter ticker or market (e.g. NASDAQ, Bitcoin, Fed)",
  },
  {
    id: "usa-uk-news",
    title: "USA / UK News",
    placeholder: "Filter story (e.g. Congress, Westminster, Treasury)",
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
  const [selectedCategory, setSelectedCategory] =
    useState<NewsCategory>("ai-news");
  const [financialSubcategory, setFinancialSubcategory] =
    useState<FinancialSubcategory>("all");
  const [regionSubcategory, setRegionSubcategory] =
    useState<RegionSubcategory>("both");

  const [focusQuery, setFocusQuery] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const [buckets, setBuckets] = useState<Record<string, DiscoveryBucket>>({});
  const [lastSelectedStory, setLastSelectedStory] =
    useState<NewsDiscoveryItem | null>(null);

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

  function handleSelectDiscoveredStory(
    item: NewsDiscoveryItem,
    allowDuplicate = false
  ) {
    setLastSelectedStory(item);
    onGenerateNews({
      newsCategory: selectedCategory,
      newsSubcategory: resolveEffectiveSubcategoryForItem(item),
      headline: item.headline,
      sourceUrl: item.url,
      sourceName: item.sourceName,
      sourceSummary: item.summary,
      newsDate: item.publishedAt,
      youtubeUrl: "",
      additionalInstructions: "",
      allowDuplicate,
    });
  }

  const visibleNewsItems = currentBucket.items
    .filter(
      (item) =>
        !coveredHeadlines.some(
          (h) => h.toLowerCase() === item.headline.toLowerCase()
        )
    )
    .slice(0, 3);

  return (
    <div className="space-y-6">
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
            Select a category and let AI discover, research, and write fresh
            news articles automatically.
          </p>
        </div>

        {/* Simple Category Selection Buttons (Icon + Name Only, Auto-Fit Without Overflow) */}
        <div
          role="radiogroup"
          aria-label="News Hub Categories"
          className="flex flex-wrap gap-2"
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
                className={`flex-1 min-w-fit flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 transition-all cursor-pointer disabled:opacity-60 ${
                  isActive
                    ? "border-blue-600 bg-blue-50/80 dark:bg-blue-950/45 shadow-xs ring-1 ring-blue-600/30"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:border-blue-300 dark:hover:border-slate-700"
                }`}
              >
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
                  className={`text-xs font-bold leading-tight whitespace-nowrap ${
                    isActive
                      ? "text-blue-700 dark:text-blue-300"
                      : "text-slate-900 dark:text-slate-100"
                  }`}
                >
                  {cat.title}
                </span>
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
              Region Coverage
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

        {/* Duplicate Warning if a selected discovered story already exists */}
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
              {lastSelectedStory && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() =>
                    handleSelectDiscoveredStory(lastSelectedStory, true)
                  }
                  className="min-h-[40px] rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
                >
                  Write Fresh Angle Anyway
                </button>
              )}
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

        {currentBucket.hasSearched && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Top{" "}
                <strong className="text-slate-800 dark:text-slate-200">
                  {visibleNewsItems.length}
                </strong>{" "}
                priority {activeMeta.title} stories
              </span>
              {currentBucket.excludedCount > 0 && (
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium">
                  {currentBucket.excludedCount} already-covered hidden
                </span>
              )}
            </div>

            {visibleNewsItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                No fresh stories matched right now. Try clearing the topic filter
                or clicking Find Today&apos;s {activeMeta.title} again.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {visibleNewsItems.map((item, idx) => (
                  <li
                    key={`${item.id}-${idx}`}
                    className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                      idx === 0
                        ? "border-blue-300 dark:border-blue-700 bg-blue-50/40 dark:bg-blue-950/20"
                        : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              idx === 0
                                ? "bg-blue-600 text-white"
                                : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {idx === 0 ? "#1 Top Priority" : `#${idx + 1}`}
                          </span>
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
