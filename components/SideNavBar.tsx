"use client";

import { useState, type ReactNode } from "react";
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
  onJumpToTop?: () => void;
  onJumpToHistory: (categoryFilter?: "all" | ArticleContentType) => void;
  onOpenSetupGuide: () => void;
  bloggerBlogUrl?: string;
  authConfigured: boolean;
  onLogout: () => void;
}

interface SidebarNavButtonProps {
  icon: ReactNode;
  label: string;
  collapsed: boolean;
  active?: boolean;
  badge?: string | number;
  badgeTone?: "neutral" | "connected";
  danger?: boolean;
  href?: string;
  title?: string;
  onClick?: () => void;
}

function SidebarNavButton({
  icon,
  label,
  collapsed,
  active = false,
  badge,
  badgeTone = "neutral",
  danger = false,
  href,
  title,
  onClick,
}: SidebarNavButtonProps) {
  const baseLayout = collapsed
    ? "mx-auto h-10 w-10 justify-center px-0"
    : "w-full px-3 py-2.5 gap-3 justify-start";

  const shapeClass = collapsed && active ? "rounded-full" : "rounded-xl";

  const stateClass = active
    ? "bg-blue-600 text-white font-semibold shadow-sm shadow-blue-600/25"
    : danger
      ? "text-slate-600 dark:text-slate-400 font-medium hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400"
      : "text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100/80 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100";

  const badgeClass = active
    ? "bg-white/20 text-white"
    : badgeTone === "connected"
      ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/80"
      : "bg-slate-100 dark:bg-slate-800/90 text-slate-500 dark:text-slate-400";

  const innerContent = (
    <>
      <span
        className={`flex items-center justify-center shrink-0 transition-transform duration-150 ${
          active ? "text-white" : "group-hover:scale-105"
        }`}
      >
        {icon}
      </span>
      {!collapsed && (
        <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
          <span className="text-[13px] tracking-[-0.01em] truncate">
            {label}
          </span>
          {badge !== undefined && (
            <span
              className={`inline-flex items-center justify-center min-w-[22px] h-5 rounded-full px-1.5 text-[11px] font-semibold transition-colors ${badgeClass}`}
            >
              {badge}
            </span>
          )}
        </span>
      )}
    </>
  );

  const sharedClass = `group flex items-center transition-all duration-150 cursor-pointer ${shapeClass} ${baseLayout} ${stateClass}`;

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={title ?? (collapsed ? label : undefined)}
        className={sharedClass}
      >
        {innerContent}
      </a>
    );
  }

  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      title={title ?? (collapsed ? label : undefined)}
      className={sharedClass}
    >
      {innerContent}
    </button>
  );
}

export function SideNavBar({
  activeMode,
  onSelectMode,
  totalArticles,
  toolsCount,
  newsCount,
  blueskyConnected,
  totalApiCount,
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
        collapsed ? "lg:w-[76px]" : "lg:w-[268px]"
      }`}
    >
      {/* Mobile Branding + Standalone Quick Switcher (< lg) */}
      <div className="lg:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080b12] px-4 py-3 space-y-3 transition-colors">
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
              <ShieldCheck
                className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">
                Independent from AlphaPost.io &bull; AI Tools &amp; AI news
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            aria-current={activeMode === "ai-tools" ? "page" : undefined}
            onClick={() => onSelectMode("ai-tools")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeMode === "ai-tools"
                ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            }`}
          >
            <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>AI Tools ({toolsCount})</span>
          </button>
          <button
            type="button"
            aria-current={activeMode === "ai-news" ? "page" : undefined}
            onClick={() => onSelectMode("ai-news")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeMode === "ai-news"
                ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            }`}
          >
            <Newspaper className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>AI News ({newsCount})</span>
          </button>
          <button
            type="button"
            aria-current={activeMode === "accounts" ? "page" : undefined}
            onClick={() => onSelectMode("accounts")}
            title="Social Accounts"
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeMode === "accounts"
                ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            }`}
          >
            <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Accounts</span>
          </button>
          <button
            type="button"
            aria-current={activeMode === "apis" ? "page" : undefined}
            onClick={() => onSelectMode("apis")}
            title="API Keys"
            className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              activeMode === "apis"
                ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                : "border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            }`}
          >
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">API</span>
          </button>
          <button
            type="button"
            onClick={() => onJumpToHistory("all")}
            title="Jump to Article History"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">History</span>
          </button>
        </div>
      </div>

      {/* Desktop Full-Height Fixed Minimalist Sidebar (lg+) */}
      <div className="hidden lg:flex flex-col h-full overflow-y-auto panel-scroll border-r border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#080b12] transition-colors">
        {/* Top Branding Section + Rail Toggle */}
        <div
          className={`border-b border-slate-100 dark:border-slate-800/70 ${
            collapsed ? "p-3 flex flex-col items-center gap-2.5" : "p-4 space-y-2.5"
          }`}
        >
          <div
            className={`flex items-center w-full ${
              collapsed ? "flex-col gap-2.5" : "justify-between gap-2"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shadow-blue-600/20 shrink-0">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <h1 className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                    Quant Post
                  </h1>
                  <span className="mt-1 inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/80">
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
              className="h-8 w-8 rounded-lg border border-transparent flex items-center justify-center text-slate-500 dark:text-slate-400 hover:border-slate-200 dark:hover:border-slate-800 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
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

        {/* MAIN MENU Section — Standalone Buttons Only */}
        <div className="px-3 pt-5 pb-4">
          {!collapsed && (
            <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Main Menu
            </p>
          )}

          <nav className="space-y-1.5" aria-label="Main Menu">
            <SidebarNavButton
              icon={<Wrench className="h-4 w-4" aria-hidden="true" />}
              label="AI Tools"
              collapsed={collapsed}
              active={activeMode === "ai-tools"}
              badge={toolsCount}
              title={`AI Tools (${toolsCount})`}
              onClick={() => onSelectMode("ai-tools")}
            />

            <SidebarNavButton
              icon={<Newspaper className="h-4 w-4" aria-hidden="true" />}
              label="AI News"
              collapsed={collapsed}
              active={activeMode === "ai-news"}
              badge={newsCount}
              title={`AI News (${newsCount})`}
              onClick={() => onSelectMode("ai-news")}
            />

            <SidebarNavButton
              icon={<Link2 className="h-4 w-4" aria-hidden="true" />}
              label="Accounts"
              collapsed={collapsed}
              active={activeMode === "accounts"}
              badge={blueskyConnected ? "1" : "0"}
              badgeTone={blueskyConnected ? "connected" : "neutral"}
              title={`Accounts (${blueskyConnected ? "1 connected" : "Not connected"})`}
              onClick={() => onSelectMode("accounts")}
            />

            <SidebarNavButton
              icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
              label="API"
              collapsed={collapsed}
              active={activeMode === "apis"}
              badge={totalApiCount}
              badgeTone={totalApiCount > 0 ? "connected" : "neutral"}
              title={`API (${totalApiCount} active keys)`}
              onClick={() => onSelectMode("apis")}
            />

            <SidebarNavButton
              icon={<History className="h-4 w-4" aria-hidden="true" />}
              label="History"
              collapsed={collapsed}
              badge={totalArticles}
              title={`History (${totalArticles})`}
              onClick={() => onJumpToHistory("all")}
            />
          </nav>
        </div>

        {/* Hairline Divider */}
        <div
          className={
            collapsed
              ? "mx-auto my-1 h-8 w-px bg-slate-200 dark:bg-slate-800"
              : "mx-4 border-t border-slate-100 dark:border-slate-800/80"
          }
        />

        {/* SETTINGS Section */}
        <div className="px-3 pt-4 pb-6 mt-auto">
          {!collapsed && (
            <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Settings
            </p>
          )}

          <div className="space-y-1">
            <SidebarNavButton
              icon={<Settings className="h-4 w-4" aria-hidden="true" />}
              label="Setup Guide"
              collapsed={collapsed}
              onClick={onOpenSetupGuide}
            />

            {bloggerBlogUrl ? (
              <SidebarNavButton
                icon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
                label="View Blog"
                collapsed={collapsed}
                href={bloggerBlogUrl}
                title="View Quant Post Blog"
              />
            ) : (
              <SidebarNavButton
                icon={<BookOpen className="h-4 w-4" aria-hidden="true" />}
                label="API Docs"
                collapsed={collapsed}
                title="API & OAuth Docs"
                onClick={onOpenSetupGuide}
              />
            )}

            {authConfigured && (
              <SidebarNavButton
                icon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                label="Sign Out"
                collapsed={collapsed}
                danger
                onClick={onLogout}
              />
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
