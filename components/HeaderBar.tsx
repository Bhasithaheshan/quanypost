"use client";

import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Link2,
  LogOut,
} from "lucide-react";
import type { SystemStatus } from "@/lib/types";
import { ThemeToggle } from "./ThemeToggle";

interface HeaderBarProps {
  status: SystemStatus | null;
  onOpenSetupGuide: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  status,
  onOpenSetupGuide,
  onLogout,
}: HeaderBarProps) {
  return (
    <header className="sticky top-0 z-30 lg:static shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm transition-colors">
      <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          {/* Left: Live Integration Connection Status */}
          <div className="flex flex-wrap items-center gap-2">
            {status && (
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusPill
                  ok={status.geminiConfigured}
                  label={
                    status.geminiKeyCount > 1
                      ? `Gemini AI (${status.geminiKeyCount} keys)`
                      : "Gemini AI"
                  }
                />
                <StatusPill
                  ok={status.cloudflareConfigured}
                  label={
                    status.cloudflareAccountCount > 1
                      ? `Workers AI (${status.cloudflareAccountCount} keys)`
                      : "Workers AI"
                  }
                />
                <StatusPill
                  ok={status.cloudinaryConfigured}
                  label="Cloudinary"
                />
                <StatusPill
                  ok={status.bloggerConnected}
                  label={
                    status.bloggerConnected && status.bloggerBlogName
                      ? `Blogger: ${status.bloggerBlogName}`
                      : "Blogger API"
                  }
                />
                <StatusPill
                  ok={status.blueskyConnected}
                  label={
                    status.blueskyConnected && status.blueskyHandle
                      ? `Bluesky: @${status.blueskyHandle}`
                      : "Bluesky"
                  }
                />
                <StatusPill
                  ok={status.mastodonConnected}
                  label={
                    status.mastodonConnected && status.mastodonHandle
                      ? `Mastodon: ${status.mastodonHandle}`
                      : "Mastodon"
                  }
                />
                <StatusPill
                  ok={status.facebookConnected}
                  label={
                    status.facebookConnected && status.facebookPageName
                      ? `Facebook: ${status.facebookPageName}`
                      : "Facebook Page"
                  }
                />
                <StatusPill
                  ok={status.telegramConnected}
                  label={
                    status.telegramConnected && status.telegramChannelName
                      ? `Telegram: ${status.telegramChannelName}`
                      : "Telegram"
                  }
                />
              </div>
            )}

            {status && status.bloggerConfigured && !status.bloggerConnected && (
              <a
                href="/api/auth/google"
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                {status.bloggerConnectionError ? "Reconnect Blogger" : "Connect Blogger"}
              </a>
            )}
          </div>

          {/* Right: Action Controls */}
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {status?.bloggerBlogUrl && (
              <a
                href={status.bloggerBlogUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <span>View Blog</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              onClick={onOpenSetupGuide}
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Setup Guide</span>
            </button>

            <ThemeToggle />

            {status?.authConfigured && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Warning strip if any integration or storage needs setup */}
        {status &&
          (!status.authConfigured ||
            !status.geminiConfigured ||
            !status.cloudinaryConfigured ||
            !status.bloggerConnected ||
            status.storageWarning) && (
            <div className="pb-3 flex flex-wrap gap-2 text-xs">
              {!status.authConfigured && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Set DASHBOARD_PASSWORD in .env.local before production deploy.
                </span>
              )}
              {(!status.geminiConfigured ||
                !status.cloudinaryConfigured ||
                !status.bloggerConnected) && (
                <button
                  type="button"
                  onClick={onOpenSetupGuide}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Missing API setup:{" "}
                    {[
                      !status.geminiConfigured && "Gemini API",
                      !status.cloudinaryConfigured && "Cloudinary",
                      !status.bloggerConnected &&
                        (status.bloggerConnectionError || "Blogger OAuth"),
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </span>
                </button>
              )}
              {status.storageWarning && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {status.storageWarning}
                </span>
              )}
            </div>
          )}
      </div>
    </header>
  );
}

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium border ${
        ok
          ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
          : "bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700"
      }`}
    >
      <CheckCircle2
        className={`h-3.5 w-3.5 ${ok ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}
        aria-hidden="true"
      />
      <span className="max-w-[170px] truncate">{label}</span>
    </span>
  );
}
