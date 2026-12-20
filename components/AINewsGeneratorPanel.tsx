"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Globe,
  Loader2,
  Newspaper,
  Search,
  Sparkles,
  Video,
} from "lucide-react";
import { extractYouTubeVideoId } from "@/lib/youtube";
import type { NewsDiscoveryItem } from "@/lib/types";
import type { DuplicateMatch } from "./ArticleGeneratorForm";

interface AINewsGeneratorPanelProps {
  isGenerating: boolean;
  duplicates: DuplicateMatch[];
  coveredHeadlines: string[];
  onGenerateNews: (values: {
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

export function AINewsGeneratorPanel({
  isGenerating,
  duplicates,
  coveredHeadlines,
  onGenerateNews,
  onSelectExisting,
  onDismissDuplicates,
}: AINewsGeneratorPanelProps) {
  // Discovery state
  const [focusQuery, setFocusQuery] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const [newsItems, setNewsItems] = useState<NewsDiscoveryItem[]>([]);
  const [excludedCount, setExcludedCount] = useState(0);
  const [hasSearched, setHasSearched] = useState(false);

  // Manual / Custom news form state
  const [headline, setHeadline] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");

  const [headlineError, setHeadlineError] = useState("");
  const [youtubeError, setYoutubeError] = useState("");

  async function handleDiscover(e?: React.FormEvent) {
    e?.preventDefault();
    setDiscoverError("");
    setDiscovering(true);
    try {
      const res = await fetch("/api/news/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ focusQuery: focusQuery.trim() }),
      });
      const data = (await res.json()) as {
        items?: NewsDiscoveryItem[];
        excludedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to fetch today's AI news.");
      }
      setNewsItems(data.items ?? []);
      setExcludedCount(data.excludedCount ?? 0);
      setHasSearched(true);
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : "Could not load AI news feed."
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
      headline: trimmedHeadline,
      sourceUrl: sourceUrl.trim(),
      newsDate: new Date().toISOString(),
      youtubeUrl: trimmedYoutube,
      additionalInstructions: additionalInstructions.trim(),
      allowDuplicate: false,
    });
  }

  // Filter out stories that were just generated in this session
  const visibleNewsItems = newsItems.filter(
    (item) =>
      !coveredHeadlines.some(
        (h) => h.toLowerCase() === item.headline.toLowerCase()
      )
  );

  return (
    <div className="space-y-6">
      {/* Live AI News Discovery */}
      <section
        aria-labelledby="discover-news-heading"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors space-y-4"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
            Today&apos;s AI News Desk
          </span>
          <h2
            id="discover-news-heading"
            className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1"
          >
            Discover &amp; Write Breaking AI News
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pulls today&apos;s latest AI news from major tech outlets and
            automatically skips stories already on your Blogger site or history.
          </p>
        </div>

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
              placeholder="Optional topic (e.g. OpenAI, Gemini, Agents)"
              aria-label="Filter today's AI news by topic"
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
            <span>{discovering ? "Scanning News..." : "Find Today's AI News"}</span>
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

        {hasSearched && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Showing <strong className="text-slate-800 dark:text-slate-200">{visibleNewsItems.length}</strong> fresh AI stories
              </span>
              {excludedCount > 0 && (
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium">
                  {excludedCount} already-covered stories hidden
                </span>
              )}
            </div>

            {visibleNewsItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                No fresh stories matched right now. Try clearing the topic filter
                or enter a story manually below.
              </p>
            ) : (
              <ul className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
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

      {/* Manual / Custom AI News Story Form */}
      <section
        aria-labelledby="custom-news-heading"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors"
      >
        <h2
          id="custom-news-heading"
          className="text-base font-bold text-slate-900 dark:text-slate-100 mb-1"
        >
          Or Write About a Specific AI News Story
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Paste any breaking headline or official announcement link to research
          and turn it into an engaging AI News article.
        </p>

        <form onSubmit={handleManualSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="news-headline-input"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              1. AI News Headline / Topic <span className="text-blue-600 dark:text-blue-400">*</span>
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
              placeholder="e.g. OpenAI launches new reasoning model update..."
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
              2. Source Article / Announcement URL{" "}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(Optional)</span>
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
              placeholder="https://openai.com/index/..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="news-youtube-input"
              className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              3. Related YouTube Video URL{" "}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(Optional)</span>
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
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(Optional)</span>
            </label>
            <textarea
              id="news-instructions-input"
              rows={2}
              disabled={isGenerating}
              value={additionalInstructions}
              onChange={(e) => setAdditionalInstructions(e.target.value)}
              placeholder="e.g. Highlight developer API pricing and what this means for UK/US startups."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Duplicate Warning for AI News */}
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
                    A matching AI News article already exists in your history or
                    on your Blogger website.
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
              {isGenerating ? "Writing AI News..." : "Generate AI News Article"}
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
