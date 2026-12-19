"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  Link2,
  Loader2,
  Share2,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import type { BlueskyAccountPublic } from "@/lib/types";

interface AccountsPanelProps {
  blueskyAccount: BlueskyAccountPublic | null;
  onAccountChanged: (account: BlueskyAccountPublic | null) => void;
}

export function AccountsPanel({
  blueskyAccount,
  onAccountChanged,
}: AccountsPanelProps) {
  const [showBlueskyForm, setShowBlueskyForm] = useState(false);
  const [handle, setHandle] = useState(blueskyAccount?.handle ?? "");
  const [appPassword, setAppPassword] = useState("");
  const [pdsUrl, setPdsUrl] = useState(
    blueskyAccount?.pdsUrl ?? "https://bsky.social"
  );
  const [showPassword, setShowPassword] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleConnectBluesky(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!handle.trim() || !appPassword.trim()) {
      setError("Enter both your Bluesky handle and an App Password.");
      return;
    }

    setConnecting(true);
    try {
      const res = await fetch("/api/accounts/bluesky", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle: handle.trim(),
          appPassword: appPassword.trim(),
          pdsUrl: pdsUrl.trim() || "https://bsky.social",
        }),
      });
      const data = (await res.json()) as {
        connected?: boolean;
        account?: BlueskyAccountPublic | null;
        error?: string;
      };
      if (!res.ok || !data.account) {
        throw new Error(data.error ?? "Could not connect Bluesky account.");
      }

      onAccountChanged(data.account);
      setAppPassword("");
      setShowBlueskyForm(false);
      setSuccess(`Connected @${data.account.handle} to Quant Post.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to connect Bluesky."
      );
    } finally {
      setConnecting(false);
    }
  }

  async function handleDisconnectBluesky() {
    setError("");
    setSuccess("");
    setDisconnecting(true);
    try {
      const res = await fetch("/api/accounts/bluesky", { method: "DELETE" });
      if (!res.ok) {
        throw new Error("Failed to disconnect Bluesky account.");
      }
      onAccountChanged(null);
      setHandle("");
      setAppPassword("");
      setSuccess("Bluesky account disconnected.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect.");
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="space-y-6 animate-fade-slide">
      {/* Page Header */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              Social Distribution Accounts
            </span>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              Connect Social Platforms
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
              Connect your social handles directly from the dashboard to share
              short hooks, featured images, and Quant Post article links with US
              readers.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Credentials encrypted server-side</span>
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}
        {success && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        {/* Platform Cards Grid */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Bluesky Card */}
          <div className="relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 flex flex-col justify-between gap-4 hover:border-blue-400 dark:hover:border-blue-600 transition-colors">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <BlueskyButterflyIcon className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Bluesky
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold mt-0.5 ${
                      blueskyAccount
                        ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                        : "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                    }`}
                  >
                    {blueskyAccount ? "1 Connected" : "Ready to Connect"}
                  </span>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Post with your Bluesky handle &amp; App Password. Automatically
              attaches your featured image and clickable Quant Post link for US
              traffic.
            </p>

            <button
              type="button"
              onClick={() => {
                setHandle(blueskyAccount?.handle ?? "");
                setError("");
                setShowBlueskyForm((prev) => !prev);
              }}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
            >
              <span>
                {showBlueskyForm
                  ? "Close Form"
                  : blueskyAccount
                    ? "Manage Bluesky →"
                    : "Connect Bluesky →"}
              </span>
            </button>
          </div>

          {/* Facebook (Coming Soon) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-5 flex flex-col justify-between gap-4 opacity-80">
            <div className="flex items-start gap-3">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center shadow-sm shrink-0">
                <Share2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Facebook Page
                </h3>
                <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                  Coming Soon
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Share AI Tools &amp; AI news summaries and featured images to your
              Facebook Page.
            </p>

            <button
              type="button"
              disabled
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-400 dark:text-slate-500 cursor-not-allowed"
            >
              Planned Integration
            </button>
          </div>

          {/* Dailymotion (Coming Soon) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-5 flex flex-col justify-between gap-4 opacity-80">
            <div className="flex items-start gap-3">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
                <Film className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Dailymotion
                </h3>
                <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                  Coming Soon
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Connect your Dailymotion channel to distribute AI tool walkthrough
              videos alongside blog posts.
            </p>

            <button
              type="button"
              disabled
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-400 dark:text-slate-500 cursor-not-allowed"
            >
              Planned Integration
            </button>
          </div>
        </div>

        {/* Bluesky Handle + App Password Connection Form */}
        {showBlueskyForm && (
          <form
            onSubmit={handleConnectBluesky}
            className="mt-6 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-4 animate-fade-slide"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <BlueskyButterflyIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>
                    {blueskyAccount
                      ? "Update Bluesky Connection"
                      : "Connect Your Bluesky Account"}
                  </span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Create a dedicated App Password inside Bluesky (Settings &rarr;
                  Privacy and Security &rarr;{" "}
                  <a
                    href="https://bsky.app/settings/app-passwords"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 dark:text-blue-400 underline inline-flex items-center gap-0.5"
                  >
                    App Passwords <ExternalLink className="h-3 w-3" />
                  </a>
                  ). Never use your main Bluesky login password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBlueskyForm(false)}
                aria-label="Close Bluesky connection form"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="bsky-handle-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Bluesky Handle <span className="text-blue-600">*</span>
                </label>
                <input
                  id="bsky-handle-input"
                  type="text"
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder="quantpost.bsky.social"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="bsky-password-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Bluesky App Password <span className="text-blue-600">*</span>
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <input
                    id="bsky-password-input"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="off"
                    value={appPassword}
                    onChange={(e) => setAppPassword(e.target.value)}
                    placeholder="xxxx-xxxx-xxxx-xxxx"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-11 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Hide app password" : "Show app password"
                    }
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="bsky-pds-input"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
              >
                PDS Server URL{" "}
                <span className="font-normal text-slate-500">
                  (Leave default https://bsky.social unless self-hosted)
                </span>
              </label>
              <input
                id="bsky-pds-input"
                type="url"
                value={pdsUrl}
                onChange={(e) => setPdsUrl(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBlueskyForm(false)}
                className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={connecting}
                className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {connecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {connecting ? "Verifying..." : "Verify & Connect Bluesky"}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* All Your Connected Accounts Section */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              All Connected Accounts
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Active social handles authorized to publish Quant Post promotions.
            </p>
          </div>
          <span className="inline-flex items-center justify-center min-w-[26px] h-6 rounded-full bg-slate-100 dark:bg-slate-800 px-2 text-xs font-bold text-slate-700 dark:text-slate-200">
            {blueskyAccount ? 1 : 0}
          </span>
        </div>

        {!blueskyAccount ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
            No social accounts connected yet. Click{" "}
            <strong className="text-slate-700 dark:text-slate-200">
              Connect Bluesky
            </strong>{" "}
            above to add your handle.
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0">
                <BlueskyButterflyIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {blueskyAccount.displayName || `@${blueskyAccount.handle}`}
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                    Connected
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                  @{blueskyAccount.handle} &bull; {blueskyAccount.pdsUrl}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={`https://bsky.app/profile/${blueskyAccount.handle}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span>Open Profile</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>

              <button
                type="button"
                disabled={disconnecting}
                onClick={handleDisconnectBluesky}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 cursor-pointer"
              >
                {disconnecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Disconnect</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function BlueskyButterflyIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M5.2 3.3C7.95 5.36 10.92 9.54 12 11.78c1.08-2.24 4.05-6.42 6.8-8.48C20.77 1.82 24 .68 24 4.34c0 .73-.42 6.13-.67 7.01-.86 3.04-4 3.82-6.8 3.34 4.88.83 6.12 3.58 3.44 6.32-5.1 5.22-7.33-1.31-7.9-2.98-.11-.31-.16-.45-.17-.33-.01-.12-.06.02-.17.33-.57 1.67-2.8 8.2-7.9 2.98-2.68-2.74-1.44-5.49 3.44-6.32-2.8.48-5.94-.3-6.8-3.34C.42 10.47 0 5.07 0 4.34 0 .68 3.23 1.82 5.2 3.3Z" />
    </svg>
  );
}
