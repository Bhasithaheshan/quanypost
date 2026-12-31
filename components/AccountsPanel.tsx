"use client";

import { useState } from "react";
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Link2,
  Loader2,
  Send,
  Share2,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  BlueskyAccountPublic,
  FacebookPagePublic,
  MastodonAccountPublic,
  TelegramChannelPublic,
} from "@/lib/types";

type SocialPlatformTab = "bluesky" | "facebook" | "mastodon" | "telegram";

interface AccountsPanelProps {
  account: BlueskyAccountPublic | null;
  onConnected: (account: BlueskyAccountPublic) => void;
  onDisconnected: () => void;
  mastodonAccount: MastodonAccountPublic | null;
  onMastodonConnected: (account: MastodonAccountPublic) => void;
  onMastodonDisconnected: () => void;
  facebookPage: FacebookPagePublic | null;
  onFacebookConnected: (page: FacebookPagePublic) => void;
  onFacebookDisconnected: () => void;
  telegramChannel: TelegramChannelPublic | null;
  onTelegramConnected: (channel: TelegramChannelPublic) => void;
  onTelegramDisconnected: () => void;
}

export function BlueskyButterflyIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? "h-5 w-5"}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z" />
    </svg>
  );
}

export function AccountsPanel({
  account,
  onConnected,
  onDisconnected,
  mastodonAccount,
  onMastodonConnected,
  onMastodonDisconnected,
  facebookPage,
  onFacebookConnected,
  onFacebookDisconnected,
  telegramChannel,
  onTelegramConnected,
  onTelegramDisconnected,
}: AccountsPanelProps) {
  const [selectedPlatform, setSelectedPlatform] =
    useState<SocialPlatformTab>("bluesky");

  // Bluesky form state
  const [handle, setHandle] = useState(account?.handle ?? "");
  const [appPassword, setAppPassword] = useState("");
  const [pdsUrl, setPdsUrl] = useState(account?.pdsUrl ?? "https://bsky.social");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmittingBsky, setIsSubmittingBsky] = useState(false);
  const [isDisconnectingBsky, setIsDisconnectingBsky] = useState(false);
  const [bskyError, setBskyError] = useState("");
  const [bskySuccess, setBskySuccess] = useState("");

  // Facebook Page form state
  const [fbPageId, setFbPageId] = useState(facebookPage?.pageId ?? "");
  const [fbToken, setFbToken] = useState("");
  const [showFbToken, setShowFbToken] = useState(false);
  const [isSubmittingFb, setIsSubmittingFb] = useState(false);
  const [isDisconnectingFb, setIsDisconnectingFb] = useState(false);
  const [fbError, setFbError] = useState("");
  const [fbSuccess, setFbSuccess] = useState("");

  // Mastodon form state
  const [mastodonInstance, setMastodonInstance] = useState(
    mastodonAccount?.instanceUrl ?? "https://mastodon.social"
  );
  const [mastodonToken, setMastodonToken] = useState("");
  const [showMastodonToken, setShowMastodonToken] = useState(false);
  const [isSubmittingMastodon, setIsSubmittingMastodon] = useState(false);
  const [isDisconnectingMastodon, setIsDisconnectingMastodon] = useState(false);
  const [mastodonError, setMastodonError] = useState("");
  const [mastodonSuccess, setMastodonSuccess] = useState("");

  // Telegram Channel form state
  const [tgChatId, setTgChatId] = useState(
    telegramChannel?.channelUsername
      ? `@${telegramChannel.channelUsername}`
      : telegramChannel?.chatId ?? ""
  );
  const [tgBotToken, setTgBotToken] = useState("");
  const [showTgToken, setShowTgToken] = useState(false);
  const [isSubmittingTg, setIsSubmittingTg] = useState(false);
  const [isDisconnectingTg, setIsDisconnectingTg] = useState(false);
  const [tgError, setTgError] = useState("");
  const [tgSuccess, setTgSuccess] = useState("");

  async function handleConnectBluesky(e: React.FormEvent) {
    e.preventDefault();
    setBskyError("");
    setBskySuccess("");
    setIsSubmittingBsky(true);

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
      const json = (await res.json()) as {
        account?: BlueskyAccountPublic;
        error?: string;
      };
      if (!res.ok || !json.account) {
        throw new Error(json.error ?? "Failed to connect Bluesky account.");
      }

      setAppPassword("");
      setHandle(json.account.handle);
      onConnected(json.account);
      setBskySuccess(
        `Connected Bluesky account @${json.account.handle} successfully!`
      );
    } catch (err) {
      setBskyError(
        err instanceof Error ? err.message : "Could not connect Bluesky."
      );
    } finally {
      setIsSubmittingBsky(false);
    }
  }

  async function handleDisconnectBluesky() {
    setBskyError("");
    setBskySuccess("");
    setIsDisconnectingBsky(true);
    try {
      const res = await fetch("/api/accounts/bluesky", { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Failed to disconnect Bluesky.");
      }
      onDisconnected();
      setBskySuccess("Bluesky account disconnected.");
    } catch (err) {
      setBskyError(
        err instanceof Error ? err.message : "Could not disconnect Bluesky."
      );
    } finally {
      setIsDisconnectingBsky(false);
    }
  }

  async function handleConnectFacebook(e: React.FormEvent) {
    e.preventDefault();
    setFbError("");
    setFbSuccess("");
    setIsSubmittingFb(true);

    try {
      const res = await fetch("/api/accounts/facebook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageId: fbPageId.trim(),
          pageAccessToken: fbToken.trim(),
        }),
      });
      const json = (await res.json()) as {
        page?: FacebookPagePublic;
        error?: string;
      };
      if (!res.ok || !json.page) {
        throw new Error(json.error ?? "Failed to connect Facebook Page.");
      }

      setFbToken("");
      setFbPageId(json.page.pageId);
      onFacebookConnected(json.page);
      setFbSuccess(
        `Connected Facebook Page "${json.page.pageName}" successfully!`
      );
    } catch (err) {
      setFbError(
        err instanceof Error ? err.message : "Could not connect Facebook Page."
      );
    } finally {
      setIsSubmittingFb(false);
    }
  }

  async function handleDisconnectFacebook() {
    setFbError("");
    setFbSuccess("");
    setIsDisconnectingFb(true);
    try {
      const res = await fetch("/api/accounts/facebook", { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Failed to disconnect Facebook Page.");
      }
      onFacebookDisconnected();
      setFbSuccess("Facebook Page disconnected.");
    } catch (err) {
      setFbError(
        err instanceof Error ? err.message : "Could not disconnect Facebook Page."
      );
    } finally {
      setIsDisconnectingFb(false);
    }
  }

  async function handleConnectMastodon(e: React.FormEvent) {
    e.preventDefault();
    setMastodonError("");
    setMastodonSuccess("");
    setIsSubmittingMastodon(true);

    try {
      const res = await fetch("/api/accounts/mastodon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instanceUrl: mastodonInstance.trim() || "https://mastodon.social",
          accessToken: mastodonToken.trim(),
        }),
      });
      const json = (await res.json()) as {
        account?: MastodonAccountPublic;
        error?: string;
      };
      if (!res.ok || !json.account) {
        throw new Error(json.error ?? "Failed to connect Mastodon account.");
      }

      setMastodonToken("");
      setMastodonInstance(json.account.instanceUrl);
      onMastodonConnected(json.account);
      setMastodonSuccess(
        `Connected Mastodon account @${json.account.username} successfully!`
      );
    } catch (err) {
      setMastodonError(
        err instanceof Error ? err.message : "Could not connect Mastodon."
      );
    } finally {
      setIsSubmittingMastodon(false);
    }
  }

  async function handleDisconnectMastodon() {
    setMastodonError("");
    setMastodonSuccess("");
    setIsDisconnectingMastodon(true);
    try {
      const res = await fetch("/api/accounts/mastodon", { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Failed to disconnect Mastodon.");
      }
      onMastodonDisconnected();
      setMastodonSuccess("Mastodon account disconnected.");
    } catch (err) {
      setMastodonError(
        err instanceof Error ? err.message : "Could not disconnect Mastodon."
      );
    } finally {
      setIsDisconnectingMastodon(false);
    }
  }

  async function handleConnectTelegram(e: React.FormEvent) {
    e.preventDefault();
    setTgError("");
    setTgSuccess("");
    setIsSubmittingTg(true);

    try {
      const res = await fetch("/api/accounts/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          botToken: tgBotToken.trim(),
          chatId: tgChatId.trim(),
        }),
      });
      const json = (await res.json()) as {
        channel?: TelegramChannelPublic;
        error?: string;
      };
      if (!res.ok || !json.channel) {
        throw new Error(json.error ?? "Failed to connect Telegram channel.");
      }

      setTgBotToken("");
      setTgChatId(
        json.channel.channelUsername
          ? `@${json.channel.channelUsername}`
          : json.channel.chatId
      );
      onTelegramConnected(json.channel);
      setTgSuccess(
        `Connected Telegram channel "${json.channel.channelTitle}" successfully!`
      );
    } catch (err) {
      setTgError(
        err instanceof Error ? err.message : "Could not connect Telegram."
      );
    } finally {
      setIsSubmittingTg(false);
    }
  }

  async function handleDisconnectTelegram() {
    setTgError("");
    setTgSuccess("");
    setIsDisconnectingTg(true);
    try {
      const res = await fetch("/api/accounts/telegram", { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Failed to disconnect Telegram channel.");
      }
      onTelegramDisconnected();
      setTgSuccess("Telegram channel disconnected.");
    } catch (err) {
      setTgError(
        err instanceof Error ? err.message : "Could not disconnect Telegram."
      );
    } finally {
      setIsDisconnectingTg(false);
    }
  }

  const totalConnected =
    (account ? 1 : 0) +
    (facebookPage ? 1 : 0) +
    (mastodonAccount ? 1 : 0) +
    (telegramChannel ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <Link2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Social Accounts
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Click any platform card below to connect your credentials, view the token setup guide, and share Quant Post articles with US &amp; UK audiences.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Connected Accounts:
            </span>
            <span className="text-sm font-bold text-blue-600 dark:text-blue-400">
              {totalConnected} / 4
            </span>
          </div>
        </div>

        {/* Platform Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mt-6">
          {/* Bluesky Card */}
          <div
            onClick={() => setSelectedPlatform("bluesky")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedPlatform("bluesky");
              }
            }}
            className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer ${
              selectedPlatform === "bluesky"
                ? "border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/40 dark:bg-sky-950/20"
                : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-sky-300 dark:hover:border-sky-700"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <BlueskyButterflyIcon className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Bluesky
                  </h2>
                  {account ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5">
                      Not Connected
                    </span>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Publish snappy hooks, featured 16:9 visuals, and direct Blogger links to reach US &amp; UK tech readers on Bluesky.
            </p>

            {account ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                @{account.handle}
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlatform("bluesky");
                }}
                className="w-full min-h-[40px] rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition-colors cursor-pointer"
              >
                {selectedPlatform === "bluesky" ? "Setup Open Below" : "Connect Bluesky"}
              </button>
            )}
          </div>

          {/* Facebook Page Card */}
          <div
            onClick={() => setSelectedPlatform("facebook")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedPlatform("facebook");
              }
            }}
            className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer ${
              selectedPlatform === "facebook"
                ? "border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/40 dark:bg-blue-950/20"
                : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-blue-300 dark:hover:border-blue-700"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Share2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Facebook Page
                  </h2>
                  {facebookPage ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 mt-0.5">
                      Click for Setup Guide
                    </span>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Share engaging editorial summaries, featured images, and Quant Post article links directly to your Facebook Page.
            </p>

            {facebookPage ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                {facebookPage.pageName}
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlatform("facebook");
                }}
                className="w-full min-h-[40px] rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                {selectedPlatform === "facebook"
                  ? "Setup Open Below"
                  : "Connect Facebook Page"}
              </button>
            )}
          </div>

          {/* Mastodon Card */}
          <div
            onClick={() => setSelectedPlatform("mastodon")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedPlatform("mastodon");
              }
            }}
            className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer ${
              selectedPlatform === "mastodon"
                ? "border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/40 dark:bg-indigo-950/20"
                : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-indigo-300 dark:hover:border-indigo-700"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <AtSign className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Mastodon
                  </h2>
                  {mastodonAccount ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 mt-0.5">
                      Click for Setup Guide
                    </span>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Publish news hooks, images, and links (up to 500 chars) to any Mastodon instance with a free Access Token.
            </p>

            {mastodonAccount ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                @{mastodonAccount.username}
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlatform("mastodon");
                }}
                className="w-full min-h-[40px] rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                {selectedPlatform === "mastodon"
                  ? "Setup Open Below"
                  : "Connect Mastodon"}
              </button>
            )}
          </div>

          {/* Telegram Channel Card */}
          <div
            onClick={() => setSelectedPlatform("telegram")}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setSelectedPlatform("telegram");
              }
            }}
            className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer ${
              selectedPlatform === "telegram"
                ? "border-cyan-500 ring-2 ring-cyan-500/20 bg-cyan-50/40 dark:bg-cyan-950/20"
                : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 hover:border-cyan-300 dark:hover:border-cyan-700"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-cyan-500 to-sky-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Send className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Telegram Channel
                  </h2>
                  {telegramChannel ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800 px-2 py-0.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300 mt-0.5">
                      Click for Setup Guide
                    </span>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Broadcast articles with cover image &amp; Read Article button directly to your public Telegram Channel via Bot API.
            </p>

            {telegramChannel ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                {telegramChannel.channelUsername
                  ? `@${telegramChannel.channelUsername}`
                  : telegramChannel.channelTitle}
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlatform("telegram");
                }}
                className="w-full min-h-[40px] rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-700 transition-colors cursor-pointer"
              >
                {selectedPlatform === "telegram"
                  ? "Setup Open Below"
                  : "Connect Telegram"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Selected Platform Setup + Step-by-Step Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {selectedPlatform === "bluesky" && (
          <>
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Connect Bluesky Account
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Your App Password is encrypted with AES-256-GCM before saving.
                  </p>
                </div>
                {account && (
                  <button
                    type="button"
                    disabled={isDisconnectingBsky}
                    onClick={handleDisconnectBluesky}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isDisconnectingBsky ? "Disconnecting..." : "Disconnect"}</span>
                  </button>
                )}
              </div>

              {bskyError && (
                <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{bskyError}</span>
                </div>
              )}

              {bskySuccess && (
                <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{bskySuccess}</span>
                </div>
              )}

              <form onSubmit={handleConnectBluesky} className="space-y-4">
                <div>
                  <label
                    htmlFor="bsky-handle"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Bluesky Handle <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="bsky-handle"
                    type="text"
                    required
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="yourname.bsky.social"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="bsky-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Bluesky App Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="bsky-password"
                      type={showPassword ? "text" : "password"}
                      required
                      value={appPassword}
                      onChange={(e) => setAppPassword(e.target.value)}
                      placeholder="xxxx-xxxx-xxxx-xxxx"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-10 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide app password" : "Show app password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="bsky-pds"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    PDS Server URL <span className="text-slate-400 font-normal">(default: https://bsky.social)</span>
                  </label>
                  <input
                    id="bsky-pds"
                    type="url"
                    value={pdsUrl}
                    onChange={(e) => setPdsUrl(e.target.value)}
                    placeholder="https://bsky.social"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingBsky}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isSubmittingBsky ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Verifying &amp; Connecting...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {account ? "Update Bluesky Connection" : "Verify & Connect Bluesky"}
                      </span>
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Step-by-Step: Get Your Bluesky App Password
                </h2>
              </div>

              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Open{" "}
                  <a
                    href="https://bsky.app/settings/app-passwords"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    bsky.app/settings/app-passwords
                  </a>{" "}
                  while signed into your Bluesky account.
                </li>
                <li>
                  Click <strong>Add App Password</strong> and name it{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    Quant Post
                  </code>
                  .
                </li>
                <li>
                  Copy the generated 16-character password (never use your main account login password).
                </li>
                <li>
                  Paste your handle (e.g.{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    yourname.bsky.social
                  </code>
                  ) and App Password on the left, then click{" "}
                  <strong>Verify &amp; Connect Bluesky</strong>.
                </li>
              </ol>
            </div>
          </>
        )}

        {selectedPlatform === "facebook" && (
          <>
            <div className="lg:col-span-7 rounded-2xl border border-blue-200 dark:border-blue-900/70 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Connect Facebook Page
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Publishes featured images, article hooks, and blog links via official Meta Graph API v21.0. Token is encrypted with AES-256-GCM.
                  </p>
                </div>
                {facebookPage && (
                  <button
                    type="button"
                    disabled={isDisconnectingFb}
                    onClick={handleDisconnectFacebook}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isDisconnectingFb ? "Disconnecting..." : "Disconnect"}</span>
                  </button>
                )}
              </div>

              {fbError && (
                <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{fbError}</span>
                </div>
              )}

              {fbSuccess && (
                <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{fbSuccess}</span>
                </div>
              )}

              <form onSubmit={handleConnectFacebook} className="space-y-4">
                <div>
                  <label
                    htmlFor="fb-page-id"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Facebook Page ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="fb-page-id"
                    type="text"
                    required
                    value={fbPageId}
                    onChange={(e) => setFbPageId(e.target.value)}
                    placeholder="e.g. 104523987654321"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="fb-page-token"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Facebook Page Access Token <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="fb-page-token"
                      type={showFbToken ? "text" : "password"}
                      required
                      value={fbToken}
                      onChange={(e) => setFbToken(e.target.value)}
                      placeholder="EAABsbCS1iHgBA..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-10 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowFbToken((v) => !v)}
                      aria-label={showFbToken ? "Hide Page Access Token" : "Show Page Access Token"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showFbToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingFb}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isSubmittingFb ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Verifying Page Token...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {facebookPage
                          ? "Update Facebook Page"
                          : "Verify & Connect Facebook Page"}
                      </span>
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-blue-200/80 dark:border-blue-900/70 bg-slate-50/70 dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Step-by-Step: Get Facebook Page ID &amp; Token
                </h2>
              </div>

              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  <strong>Find Page ID:</strong> Open your Facebook Page &rarr;{" "}
                  <strong>About &rarr; Page transparency</strong> and copy the numeric{" "}
                  <strong>Page ID</strong>.
                </li>
                <li>
                  <strong>Create Meta App:</strong> Go to{" "}
                  <a
                    href="https://developers.facebook.com/apps/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    developers.facebook.com/apps
                  </a>{" "}
                  and create/select a Business App.
                </li>
                <li>
                  <strong>Open Graph API Explorer:</strong> Visit{" "}
                  <a
                    href="https://developers.facebook.com/tools/explorer/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Graph API Explorer
                  </a>{" "}
                  and choose your Meta App on the top right.
                </li>
                <li>
                  <strong>Add Permissions:</strong> Under <em>Permissions</em>, add{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    pages_show_list
                  </code>
                  ,{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    pages_read_engagement
                  </code>{" "}
                  &amp;{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    pages_manage_posts
                  </code>
                  , then click <strong>Generate Access Token</strong>.
                </li>
                <li>
                  <strong>Select Your Page:</strong> In the <em>User or Page</em> dropdown, switch from User Token to your <strong>Facebook Page name</strong>, then copy that <strong>Page Access Token</strong> here.
                </li>
              </ol>

              <div className="rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-[11px] text-blue-800 dark:text-blue-200 leading-relaxed">
                <strong>Pro Tip (Never-Expiring Token):</strong> Click the info{" "}
                <code className="font-mono">(i)</code> icon next to your token in Graph API Explorer &rarr; <em>Open in Access Token Tool</em> &rarr; <em>Extend Access Token</em>.
              </div>
            </div>
          </>
        )}

        {selectedPlatform === "mastodon" && (
          <>
            <div className="lg:col-span-7 rounded-2xl border border-indigo-200 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Connect Mastodon Account
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Works with mastodon.social or any Mastodon server. Token is encrypted with AES-256-GCM before storage.
                  </p>
                </div>
                {mastodonAccount && (
                  <button
                    type="button"
                    disabled={isDisconnectingMastodon}
                    onClick={handleDisconnectMastodon}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isDisconnectingMastodon ? "Disconnecting..." : "Disconnect"}</span>
                  </button>
                )}
              </div>

              {mastodonError && (
                <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{mastodonError}</span>
                </div>
              )}

              {mastodonSuccess && (
                <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{mastodonSuccess}</span>
                </div>
              )}

              <form onSubmit={handleConnectMastodon} className="space-y-4">
                <div>
                  <label
                    htmlFor="mastodon-instance"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Mastodon Instance URL <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="mastodon-instance"
                    type="url"
                    required
                    value={mastodonInstance}
                    onChange={(e) => setMastodonInstance(e.target.value)}
                    placeholder="https://mastodon.social"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mastodon-token"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Mastodon Access Token <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="mastodon-token"
                      type={showMastodonToken ? "text" : "password"}
                      required
                      value={mastodonToken}
                      onChange={(e) => setMastodonToken(e.target.value)}
                      placeholder="Paste Your access token from Development settings"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-10 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMastodonToken((v) => !v)}
                      aria-label={showMastodonToken ? "Hide access token" : "Show access token"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showMastodonToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingMastodon}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isSubmittingMastodon ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Verifying Token...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {mastodonAccount
                          ? "Update Mastodon Connection"
                          : "Verify & Connect Mastodon"}
                      </span>
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-indigo-200/80 dark:border-indigo-900/70 bg-slate-50/70 dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Step-by-Step: Get Your Mastodon Access Token
                </h2>
              </div>

              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Sign in to your Mastodon server (for example{" "}
                  <a
                    href="https://mastodon.social/settings/applications"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    mastodon.social/settings/applications
                  </a>
                  ).
                </li>
                <li>
                  Go to <strong>Preferences &rarr; Development</strong> and click{" "}
                  <strong>New application</strong>.
                </li>
                <li>
                  Enter <strong>Application name:</strong>{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    Quant Post
                  </code>
                  .
                </li>
                <li>
                  Under <strong>Scopes</strong>, make sure{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    read:accounts
                  </code>
                  ,{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    write:statuses
                  </code>
                  , and{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    write:media
                  </code>{" "}
                  are checked.
                </li>
                <li>
                  Click <strong>Submit</strong>, reopen the <em>Quant Post</em> app, copy{" "}
                  <strong>Your access token</strong>, and paste it here!
                </li>
              </ol>

              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 text-[11px] text-indigo-800 dark:text-indigo-200 leading-relaxed">
                <strong>Free &amp; Permanent:</strong> Mastodon Access Tokens are 100% free and do not expire unless you revoke the app.
              </div>
            </div>
          </>
        )}

        {selectedPlatform === "telegram" && (
          <>
            <div className="lg:col-span-7 rounded-2xl border border-cyan-200 dark:border-cyan-900/70 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Connect Telegram Public Channel
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Posts your featured image, hook summary, and clickable Blogger article button automatically. Bot Token is AES-256-GCM encrypted.
                  </p>
                </div>
                {telegramChannel && (
                  <button
                    type="button"
                    disabled={isDisconnectingTg}
                    onClick={handleDisconnectTelegram}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isDisconnectingTg ? "Disconnecting..." : "Disconnect"}</span>
                  </button>
                )}
              </div>

              {tgError && (
                <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{tgError}</span>
                </div>
              )}

              {tgSuccess && (
                <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{tgSuccess}</span>
                </div>
              )}

              <form onSubmit={handleConnectTelegram} className="space-y-4">
                <div>
                  <label
                    htmlFor="tg-chat-id"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Public Channel @username or Chat ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="tg-chat-id"
                    type="text"
                    required
                    value={tgChatId}
                    onChange={(e) => setTgChatId(e.target.value)}
                    placeholder="@aibeyond (or https://t.me/aibeyond or -100...)"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="tg-bot-token"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Telegram Bot Token <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="tg-bot-token"
                      type={showTgToken ? "text" : "password"}
                      required
                      value={tgBotToken}
                      onChange={(e) => setTgBotToken(e.target.value)}
                      placeholder="123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-10 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTgToken((v) => !v)}
                      aria-label={showTgToken ? "Hide Bot Token" : "Show Bot Token"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showTgToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingTg}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-cyan-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-cyan-700 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isSubmittingTg ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Verifying Bot &amp; Channel...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {telegramChannel
                          ? "Update Telegram Connection"
                          : "Verify & Connect Telegram"}
                      </span>
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-cyan-200/80 dark:border-cyan-900/70 bg-slate-50/70 dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Step-by-Step: Connect Telegram Channel
                </h2>
              </div>

              <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  <strong>Create Bot:</strong> Open{" "}
                  <a
                    href="https://t.me/BotFather"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-cyan-600 dark:text-cyan-400 hover:underline"
                  >
                    @BotFather
                  </a>{" "}
                  in Telegram, send <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">/newbot</code>, give it a name (e.g. <em>AI &amp; Beyond Poster</em>), and copy the <strong>HTTP API Bot Token</strong>.
                </li>
                <li>
                  <strong>Add Bot as Channel Admin:</strong> Open your <strong>AI &amp; Beyond</strong> Telegram Channel &rarr; <strong>Administrators &rarr; Add Admin</strong>.
                </li>
                <li>
                  Search for your new bot&apos;s <code className="font-mono">@username</code> and grant it the <strong>Post Messages</strong> permission.
                </li>
                <li>
                  Enter your public channel handle (e.g.{" "}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono">
                    @yourchannel
                  </code>
                  ) and Bot Token on the left, then click <strong>Verify &amp; Connect Telegram</strong>!
                </li>
              </ol>

              <div className="rounded-xl border border-cyan-200 dark:border-cyan-800/70 bg-cyan-50/70 dark:bg-cyan-950/30 p-3 text-[11px] text-cyan-800 dark:text-cyan-200 leading-relaxed">
                <strong>100% Free &amp; Instant:</strong> Telegram Bot API is free with no token expiry and includes a clickable <em>Read Full Article</em> button under each post.
              </div>
            </div>
          </>
        )}
      </div>

      {/* Connected Accounts List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              All Connected Accounts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active destinations available inside your Article Preview publishing controls.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            {totalConnected} Active
          </span>
        </div>

        {totalConnected === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No social accounts connected yet. Select Bluesky, Facebook Page, or Mastodon above to connect your account.
          </div>
        ) : (
          <div className="space-y-3">
            {account && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white text-xs font-bold shrink-0">
                    BS
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {account.displayName ? `${account.displayName} (@${account.handle})` : `@${account.handle}`}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Bluesky &bull; DID: {account.did}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={`https://bsky.app/profile/${account.handle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>Open Profile</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    disabled={isDisconnectingBsky}
                    onClick={handleDisconnectBluesky}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            )}

            {facebookPage && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white text-xs font-bold shrink-0">
                    FB
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {facebookPage.pageName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Facebook Page &bull; ID: {facebookPage.pageId}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {facebookPage.pageUrl && (
                    <a
                      href={facebookPage.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>Open Page</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={isDisconnectingFb}
                    onClick={handleDisconnectFacebook}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            )}

            {mastodonAccount && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white text-xs font-bold shrink-0">
                    MD
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {mastodonAccount.displayName
                        ? `${mastodonAccount.displayName} (@${mastodonAccount.username})`
                        : `@${mastodonAccount.username}`}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Mastodon &bull; {mastodonAccount.instanceUrl}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={mastodonAccount.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>Open Profile</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    disabled={isDisconnectingMastodon}
                    onClick={handleDisconnectMastodon}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            )}

            {telegramChannel && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-600 text-white text-xs font-bold shrink-0">
                    TG
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {telegramChannel.channelTitle}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Telegram Channel &bull;{" "}
                      {telegramChannel.channelUsername
                        ? `@${telegramChannel.channelUsername}`
                        : `Chat ID: ${telegramChannel.chatId}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {telegramChannel.channelUrl && (
                    <a
                      href={telegramChannel.channelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>Open Channel</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={isDisconnectingTg}
                    onClick={handleDisconnectTelegram}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
