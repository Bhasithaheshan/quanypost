"use client";

import { useState } from "react";
import {
  BookOpen,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  History,
  KeyRound,
  Link2,
  LogOut,
  Newspaper,
  Settings,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { ArticleContentType, StudioView } from "@/lib/types";

interface SideNavBarProps {
  activeMode: StudioView;
  onSelectMode: (mode: StudioView) => void;
  totalArticles: number;
  toolsCount: number;
  newsCount: number;
  blueskyConnected: boolean;
  totalApiCount: number;
  onJumpToTop: () => void;
  onJumpToHistory: (categoryFilter?: "all" | ArticleContentType) => void;
  onOpenSetupGuide: () => void;
  bloggerBlogUrl?: string;
  authConfigured: boolean;
  onLogout: () => void;
}

export function SideNavBar({
  activeMode,
  onSelectMode,
  totalArticles,
  toolsCount,
  newsCount,
  blueskyConnected,
  totalApiCount,
  onJumpToTop,
  onJumpToHistory,
  onOpenSetupGuide,
  bloggerBlogUrl,
  authConfigured,
  onLogout,
}: SideNavBarProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      aria-label="Workspace navigation"
      className={`w-full shrink-0 lg:h-full transition-[width] duration-200 ease-out ${
        collapsed ? "lg:w-[76px]" : "lg:w-[272px]"
      }`}
    >
      {/* Mobile Branding + Quick Switcher (< lg) */}
      <div className="lg:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#05070c] px-4 py-3 space-y-3 transition-colors">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
            <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Quant Post
              </h1>
              <span className="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                Tools &amp; News Studio
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Independent from AlphaPost.io &bull; AI Tools &amp; AI news
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-current={activeMode === "ai-tools" ? "page" : undefined}
            onClick={() => onSelectMode("ai-tools")}
            className={`flex-1 inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeMode === "ai-tools"
                ? "bg-blue-600 text-white shadow-xs"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            }`}
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
            <span>AI Tools ({toolsCount})</span>
          </button>
          <button
            type="button"
            aria-current={activeMode === "ai-news" ? "page" : undefined}
            onClick={() => onSelectMode("ai-news")}
            className={`flex-1 inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeMode === "ai-news"
                ? "bg-blue-600 text-white shadow-xs"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            }`}
          >
            <Newspaper className="h-4 w-4" aria-hidden="true" />
            <span>AI News ({newsCount})</span>
          </button>
          <button
            type="button"
            aria-current={activeMode === "accounts" ? "page" : undefined}
            onClick={() => onSelectMode("accounts")}
            title="Social Accounts"
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeMode === "accounts"
                ? "bg-blue-600 text-white shadow-xs"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            }`}
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Accounts</span>
          </button>
          <button
            type="button"
            aria-current={activeMode === "apis" ? "page" : undefined}
            onClick={() => onSelectMode("apis")}
            title="API Keys"
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeMode === "apis"
                ? "bg-blue-600 text-white shadow-xs"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            }`}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">API</span>
          </button>
          <button
            type="button"
            onClick={() => onJumpToHistory("all")}
            title="Jump to Article History"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">History</span>
          </button>
        </div>
      </div>

      {/* Desktop Full-Height Fixed & Independently Scrollable Sidebar (lg+) */}
      <div className="hidden lg:flex flex-col h-full overflow-y-auto border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#05070c] transition-colors">
        {/* Top Branding Section + Collapse Toggle */}
        <div
          className={`border-b border-slate-100 dark:border-slate-800/80 ${
            collapsed ? "p-3 flex flex-col items-center gap-2.5" : "p-4 space-y-2.5"
          }`}
        >
          <div
            className={`flex items-start w-full ${
              collapsed ? "flex-col items-center gap-2" : "justify-between gap-2"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <h1 className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                    Quant Post
                  </h1>
                  <span className="mt-1 inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                    Tools &amp; News Studio
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
            >
              {collapsed ? (
                <ChevronsRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {!collapsed && (
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
              <ShieldCheck
                className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Independent from AlphaPost.io &bull; Publishes under{" "}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                  AI Tools
                </strong>{" "}
                or{" "}
                <strong className="font-semibold text-slate-700 dark:text-slate-200">
                  AI news
                </strong>
              </span>
            </p>
          )}
        </div>

        {/* MAIN MENU Section */}
        <div className="px-3 pt-4 pb-3">
          {!collapsed && (
            <p className="px-2.5 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Main Menu
            </p>
          )}

          <nav className="space-y-1.5">
            {/* AI Tools */}
            <div>
              <button
                type="button"
                aria-current={activeMode === "ai-tools" ? "page" : undefined}
                onClick={() => onSelectMode("ai-tools")}
                title={collapsed ? `AI Tools (${toolsCount})` : undefined}
                className={`group flex items-center w-full rounded-xl py-2 text-left transition-colors cursor-pointer ${
                  collapsed ? "justify-center px-0" : "px-2.5 gap-3"
                } ${
                  activeMode === "ai-tools"
                    ? "bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-white font-semibold"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                <span
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    activeMode === "ai-tools"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100"
                  }`}
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                </span>
                {!collapsed && (
                  <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
                    <span className="text-[13px] truncate">AI Tools</span>
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {toolsCount}
                    </span>
                  </span>
                )}
              </button>

              {!collapsed && activeMode === "ai-tools" && (
                <div className="ml-[22px] mt-1 space-y-0.5 border-l border-slate-200 dark:border-slate-700 pl-3">
                  <button
                    type="button"
                    onClick={onJumpToTop}
                    className="relative flex items-center w-full py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer before:content-[''] before:absolute before:-left-3 before:top-1/2 before:w-2.5 before:border-t before:border-slate-200 dark:before:border-slate-700"
                  >
                    New Tool Article
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToHistory("ai-tools")}
                    className="relative flex items-center w-full py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer before:content-[''] before:absolute before:-left-3 before:top-1/2 before:w-2.5 before:border-t before:border-slate-200 dark:before:border-slate-700"
                  >
                    Tools History
                  </button>
                </div>
              )}
            </div>

            {/* AI News */}
            <div>
              <button
                type="button"
                aria-current={activeMode === "ai-news" ? "page" : undefined}
                onClick={() => onSelectMode("ai-news")}
                title={collapsed ? `AI News (${newsCount})` : undefined}
                className={`group flex items-center w-full rounded-xl py-2 text-left transition-colors cursor-pointer ${
                  collapsed ? "justify-center px-0" : "px-2.5 gap-3"
                } ${
                  activeMode === "ai-news"
                    ? "bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-white font-semibold"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                <span
                  className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    activeMode === "ai-news"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100"
                  }`}
                >
                  <Newspaper className="h-4 w-4" aria-hidden="true" />
                </span>
                {!collapsed && (
                  <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
                    <span className="text-[13px] truncate">AI News</span>
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {newsCount}
                    </span>
                  </span>
                )}
              </button>

              {!collapsed && activeMode === "ai-news" && (
                <div className="ml-[22px] mt-1 space-y-0.5 border-l border-slate-200 dark:border-slate-700 pl-3">
                  <button
                    type="button"
                    onClick={onJumpToTop}
                    className="relative flex items-center w-full py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer before:content-[''] before:absolute before:-left-3 before:top-1/2 before:w-2.5 before:border-t before:border-slate-200 dark:before:border-slate-700"
                  >
                    Today&apos;s News
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToHistory("ai-news")}
                    className="relative flex items-center w-full py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer before:content-[''] before:absolute before:-left-3 before:top-1/2 before:w-2.5 before:border-t before:border-slate-200 dark:before:border-slate-700"
                  >
                    News History
                  </button>
                </div>
              )}
            </div>

            {/* Accounts */}
            <button
              type="button"
              aria-current={activeMode === "accounts" ? "page" : undefined}
              onClick={() => onSelectMode("accounts")}
              title={
                collapsed
                  ? `Accounts (${blueskyConnected ? "1 connected" : "Not connected"})`
                  : undefined
              }
              className={`group flex items-center w-full rounded-xl py-2 text-left transition-colors cursor-pointer ${
                collapsed ? "justify-center px-0" : "px-2.5 gap-3"
              } ${
                activeMode === "accounts"
                  ? "bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-white font-semibold"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <span
                className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  activeMode === "accounts"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100"
                }`}
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
              </span>
              {!collapsed && (
                <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[13px] truncate">Accounts</span>
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-5 rounded-full px-1.5 text-[10px] font-semibold ${
                      blueskyConnected
                        ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {blueskyConnected ? "1" : "0"}
                  </span>
                </span>
              )}
            </button>

            {/* API */}
            <button
              type="button"
              aria-current={activeMode === "apis" ? "page" : undefined}
              onClick={() => onSelectMode("apis")}
              title={
                collapsed
                  ? `API (${totalApiCount} active keys)`
                  : undefined
              }
              className={`group flex items-center w-full rounded-xl py-2 text-left transition-colors cursor-pointer ${
                collapsed ? "justify-center px-0" : "px-2.5 gap-3"
              } ${
                activeMode === "apis"
                  ? "bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-white font-semibold"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <span
                className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  activeMode === "apis"
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100"
                }`}
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </span>
              {!collapsed && (
                <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[13px] truncate">API</span>
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-5 rounded-full px-1.5 text-[10px] font-semibold ${
                      totalApiCount > 0
                        ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {totalApiCount}
                  </span>
                </span>
              )}
            </button>

            {/* History */}
            <button
              type="button"
              onClick={() => onJumpToHistory("all")}
              title={collapsed ? `History (${totalArticles})` : undefined}
              className={`group flex items-center w-full rounded-xl py-2 text-left text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer ${
                collapsed ? "justify-center px-0" : "px-2.5 gap-3"
              }`}
            >
              <span className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100">
                <History className="h-4 w-4" aria-hidden="true" />
              </span>
              {!collapsed && (
                <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[13px] truncate">History</span>
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 rounded-full bg-slate-100 dark:bg-slate-800 px-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {totalArticles}
                  </span>
                </span>
              )}
            </button>
          </nav>
        </div>

        {/* Divider */}
        <div className="mx-3 border-t border-slate-100 dark:border-slate-800" />

        {/* SETTINGS Section */}
        <div className="px-3 pt-3 pb-6 mt-auto">
          {!collapsed && (
            <p className="px-2.5 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Settings
            </p>
          )}

          <div className="space-y-1">
            <button
              type="button"
              onClick={onOpenSetupGuide}
              title={collapsed ? "Setup Guide" : undefined}
              className={`group flex items-center w-full rounded-xl py-2 text-left text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer ${
                collapsed ? "justify-center px-0" : "px-2.5 gap-3"
              }`}
            >
              <span className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0">
                <Settings className="h-4 w-4" aria-hidden="true" />
              </span>
              {!collapsed && (
                <span className="text-[13px] truncate">Setup Guide</span>
              )}
            </button>

            {bloggerBlogUrl ? (
              <a
                href={bloggerBlogUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={collapsed ? "View Quant Post Blog" : undefined}
                className={`group flex items-center w-full rounded-xl py-2 text-left text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 transition-colors ${
                  collapsed ? "justify-center px-0" : "px-2.5 gap-3"
                }`}
              >
                <span className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0">
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </span>
                {!collapsed && (
                  <span className="text-[13px] truncate">View Blog</span>
                )}
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSetupGuide}
                title={collapsed ? "API & OAuth Docs" : undefined}
                className={`group flex items-center w-full rounded-xl py-2 text-left text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer ${
                  collapsed ? "justify-center px-0" : "px-2.5 gap-3"
                }`}
              >
                <span className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0">
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                </span>
                {!collapsed && (
                  <span className="text-[13px] truncate">API Docs</span>
                )}
              </button>
            )}

            {authConfigured && (
              <button
                type="button"
                onClick={onLogout}
                title={collapsed ? "Sign Out" : undefined}
                className={`group flex items-center w-full rounded-xl py-2 text-left text-slate-600 dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer ${
                  collapsed ? "justify-center px-0" : "px-2.5 gap-3"
                }`}
              >
                <span className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0">
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </span>
                {!collapsed && (
                  <span className="text-[13px] truncate">Sign Out</span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
