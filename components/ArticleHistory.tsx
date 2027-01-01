"use client";

import { useState } from "react";
import {
  ExternalLink,
  Eye,
  History,
  Trash2,
} from "lucide-react";
import type { ArticleContentType, ArticleRecord, ArticleStatus } from "@/lib/types";

interface ArticleHistoryProps {
  articles: ArticleRecord[];
  selectedId: string | null;
  searchQuery?: string;
  categoryFilter?: "all" | ArticleContentType;
  onCategoryFilterChange?: (cat: "all" | ArticleContentType) => void;
  onSelect: (article: ArticleRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

type FilterValue = "all" | "ready" | "needs_review" | "blogger_draft" | "published";

export function ArticleHistory({
  articles,
  selectedId,
  searchQuery = "",
  categoryFilter = "all",
  onCategoryFilterChange,
  onSelect,
  onDelete,
}: ArticleHistoryProps) {
  const [filter, setFilter] = useState<FilterValue>("all");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const hasLegacyTools = articles.some(
    (item) => !item.contentType || item.contentType === "ai-tools"
  );

  const filtered = articles.filter((item) => {
    if (filter !== "all" && item.status !== filter) return false;
    const itemCat: ArticleContentType =
      item.newsCategory ?? item.contentType ?? "ai-tools";
    if (categoryFilter !== "all" && itemCat !== categoryFilter) return false;
    if (normalizedQuery) {
      const hay = `${item.toolName} ${item.seo.seoTitle} ${item.seo.labels.join(" ")}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      aria-labelledby="history-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <History className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 id="history-heading" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Article History
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reopen saved drafts or inspect published AI News, Financial News &amp; USA / UK News articles.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCategoryFilterChange && (
            <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
              {(
                [
                  ["all", "All Types"],
                  ["ai-news", "AI News"],
                  ["financial-news", "Financial News"],
                  ["usa-uk-news", "USA / UK News"],
                  ...(hasLegacyTools ? ([["ai-tools", "AI Tools"]] as const) : []),
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onCategoryFilterChange(cat)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === cat
                      ? "bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
          {(
            [
              ["all", `All (${articles.length})`],
              ["ready", "Ready"],
              ["needs_review", "Needs Review"],
              ["blogger_draft", "Blogger Drafts"],
              ["published", "Published"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                filter === val
                  ? "bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No articles in this view yet. Generate your first AI Tools article above.
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="history-heading"
          className="history-table-wrapper"
        >
          <table className="history-table w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 pr-4">Category</th>
                <th className="py-3 px-4">Topic / Tool</th>
                <th className="py-3 px-4">Article Title</th>
                <th className="py-3 px-4">Created Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Blogger URL</th>
                <th className="py-3 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((item) => {
                const isSelected = selectedId === item.id;
                const cat = item.newsCategory ?? item.contentType ?? "ai-tools";
                const categoryPill =
                  cat === "financial-news"
                    ? {
                        label: "Financial News",
                        classes:
                          "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
                      }
                    : cat === "usa-uk-news"
                      ? {
                          label:
                            item.newsSubcategory === "uk"
                              ? "UK News"
                              : item.newsSubcategory === "usa"
                                ? "USA News"
                                : "USA / UK News",
                          classes:
                            "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
                        }
                      : cat === "ai-news"
                        ? {
                            label: "AI News",
                            classes:
                              "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
                          }
                        : {
                            label: "AI Tools",
                            classes:
                              "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
                          };
                return (
                  <tr
                    key={item.id}
                    className={`transition-colors ${
                      isSelected
                        ? "bg-blue-50/50 dark:bg-blue-950/30"
                        : "hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <td data-label="Category" className="py-3.5 pr-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold border ${categoryPill.classes}`}
                      >
                        {categoryPill.label}
                      </span>
                    </td>
                    <td
                      data-label="Topic / Tool"
                      className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100 max-w-[200px] truncate"
                    >
                      {item.toolName}
                    </td>
                    <td
                      data-label="Title"
                      className="py-3.5 px-4 text-slate-700 dark:text-slate-300 max-w-xs truncate"
                    >
                      {item.seo.seoTitle}
                    </td>
                    <td
                      data-label="Created"
                      className="py-3.5 px-4 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap"
                    >
                      {new Date(item.createdAt).toLocaleDateString("en-US", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td data-label="Status" className="py-3.5 px-4 whitespace-nowrap">
                      <HistoryStatusPill status={item.status} />
                    </td>
                    <td data-label="Blogger URL" className="py-3.5 px-4 whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center gap-1.5">
                        {item.bloggerUrl ? (
                          <a
                            href={item.bloggerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <span>Open Post</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500">Not published</span>
                        )}
                        {item.blueskyPostUrl && (
                          <a
                            href={item.blueskyPostUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100"
                          >
                            <span>Bluesky</span>
                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                          </a>
                        )}
                        {item.mastodonPostUrl && (
                          <a
                            href={item.mastodonPostUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                          >
                            <span>Mastodon</span>
                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                          </a>
                        )}
                        {item.facebookPostUrl && (
                          <a
                            href={item.facebookPostUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                          >
                            <span>Facebook</span>
                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                          </a>
                        )}
                        {item.telegramPostUrl && (
                          <a
                            href={item.telegramPostUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-100"
                          >
                            <span>Telegram</span>
                            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td
                      data-label="Actions"
                      className="py-3.5 pl-4 text-right whitespace-nowrap"
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelect(item)}
                          className="inline-flex items-center gap-1 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-300 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isSelected ? "Viewing" : "Open"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDelete(item.id)}
                          aria-label={`Remove ${item.toolName} from local history`}
                          className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-400 hover:border-red-200 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function HistoryStatusPill({ status }: { status: ArticleStatus }) {
  const map: Record<ArticleStatus, { text: string; classes: string }> = {
    ready: {
      text: "Ready",
      classes: "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    },
    needs_review: {
      text: "NEEDS REVIEW",
      classes: "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700",
    },
    draft: {
      text: "Draft",
      classes: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
    },
    blogger_draft: {
      text: "Blogger Draft",
      classes: "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800",
    },
    published: {
      text: "Published",
      classes: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    },
    failed: {
      text: "Failed",
      classes: "bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
    },
  };
  const cfg = map[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.classes}`}
    >
      {cfg.text}
    </span>
  );
}
