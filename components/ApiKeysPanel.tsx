"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { ApiKeysConfigPublic } from "@/lib/types";

interface ApiKeysPanelProps {
  apiConfig: ApiKeysConfigPublic;
  onConfigChanged: (config: ApiKeysConfigPublic) => void;
}

const CLOUDFLARE_MODEL_OPTIONS = [
  {
    value: "@cf/black-forest-labs/flux-1-schnell",
    label: "FLUX.1 Schnell (Recommended • Fast & High Quality)",
  },
  {
    value: "@cf/leonardo/lucid-origin",
    label: "Leonardo Lucid Origin (Native 1280x720 16:9)",
  },
  {
    value: "@cf/stabilityai/stable-diffusion-xl-base-1.0",
    label: "Stable Diffusion XL 1.0 (Fallback)",
  },
];

export function ApiKeysPanel({
  apiConfig,
  onConfigChanged,
}: ApiKeysPanelProps) {
  const [activeForm, setActiveForm] = useState<null | "gemini" | "cloudflare">(
    null
  );

  // Gemini form state
  const [geminiLabel, setGeminiLabel] = useState("");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [showGeminiKey, setShowGeminiKey] = useState(false);

  // Cloudflare form state
  const [cfLabel, setCfLabel] = useState("");
  const [cfAccountId, setCfAccountId] = useState("");
  const [cfApiToken, setCfApiToken] = useState("");
  const [cfModel, setCfModel] = useState("@cf/black-forest-labs/flux-1-schnell");
  const [showCfToken, setShowCfToken] = useState(false);

  // Operation state
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleAddGeminiKey(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!geminiApiKey.trim()) {
      setError("Paste a valid Google Gemini API key.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/apis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "gemini",
          label: geminiLabel.trim() || undefined,
          apiKey: geminiApiKey.trim(),
        }),
      });
      const data = (await res.json()) as {
        config?: ApiKeysConfigPublic;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error ?? "Failed to save Gemini API key.");
      }

      onConfigChanged(data.config);
      setGeminiLabel("");
      setGeminiApiKey("");
      setActiveForm(null);
      setSuccess(
        data.message || "Verified and saved Gemini API key to failover pool."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add Gemini API key."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAddCloudflareAccount(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!cfAccountId.trim() || !cfApiToken.trim()) {
      setError("Enter both your Cloudflare Account ID and Workers AI Token.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/apis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "cloudflare",
          label: cfLabel.trim() || undefined,
          accountId: cfAccountId.trim(),
          apiToken: cfApiToken.trim(),
          model: cfModel,
        }),
      });
      const data = (await res.json()) as {
        config?: ApiKeysConfigPublic;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(
          data.error ?? "Failed to save Cloudflare Workers AI credentials."
        );
      }

      onConfigChanged(data.config);
      setCfLabel("");
      setCfAccountId("");
      setCfApiToken("");
      setActiveForm(null);
      setSuccess(
        data.message ||
          "Verified and saved Cloudflare Workers AI account to failover pool."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not add Cloudflare Workers AI credentials."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleTestCredential(
    provider: "gemini" | "cloudflare",
    id: string,
    label: string
  ) {
    setError("");
    setSuccess("");
    setBusyId(`test:${id}`);
    try {
      const res = await fetch("/api/apis", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, id }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(
          data.message || data.error || `Verification failed for ${label}.`
        );
      }
      setSuccess(`${label}: ${data.message || "Active & verified."}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveCredential(
    provider: "gemini" | "cloudflare",
    id: string,
    label: string
  ) {
    setError("");
    setSuccess("");
    setBusyId(`del:${id}`);
    try {
      const res = await fetch("/api/apis", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, id }),
      });
      const data = (await res.json()) as {
        config?: ApiKeysConfigPublic;
        error?: string;
      };
      if (!res.ok || !data.config) {
        throw new Error(data.error ?? "Failed to remove API credential.");
      }
      onConfigChanged(data.config);
      setSuccess(`Removed "${label}" from the rotation pool.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove entry.");
    } finally {
      setBusyId(null);
    }
  }

  const geminiFull =
    apiConfig.geminiKeys.length >= apiConfig.maxPerProvider;
  const cfFull =
    apiConfig.cloudflareAccounts.length >= apiConfig.maxPerProvider;

  return (
    <div className="space-y-6 animate-fade-slide">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              AI Provider API Pool &amp; Auto-Failover
            </span>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
              Connect Gemini &amp; Workers AI Keys
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
              Gemini researches and writes your US/UK articles while Cloudflare
              Workers AI generates 16:9 featured images. Add up to{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {apiConfig.maxPerProvider} keys per provider
              </strong>{" "}
              — if one hits a daily limit or quota, Quant Post automatically
              rotates to the next key.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <ShieldCheck
              className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            <span>AES-256 encrypted in storage</span>
          </span>
        </div>

        {/* Alerts */}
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
            <CheckCircle2
              className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0"
              aria-hidden="true"
            />
            <span>{success}</span>
          </div>
        )}

        {/* Two Main Provider Cards */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card 1: Google Gemini AI */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 flex flex-col justify-between gap-4 hover:border-blue-400 dark:hover:border-blue-600 transition-colors">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Sparkles className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Google Gemini AI
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                        apiConfig.totalGeminiKeys > 0
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {apiConfig.geminiKeys.length}/{apiConfig.maxPerProvider}{" "}
                      Saved
                    </span>
                    {apiConfig.envGeminiKeyCount > 0 && (
                      <span className="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                        +{apiConfig.envGeminiKeyCount} Env Backup
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Handles AI Tool &amp; AI News research, full US/UK editorial
              writing, SEO metadata, Bluesky hooks, and image art prompts.
            </p>

            <button
              type="button"
              disabled={geminiFull}
              onClick={() => {
                setError("");
                setActiveForm((prev) => (prev === "gemini" ? null : "gemini"));
              }}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>
                {activeForm === "gemini"
                  ? "Close Form"
                  : geminiFull
                    ? `Limit Reached (${apiConfig.maxPerProvider}/${apiConfig.maxPerProvider})`
                    : "Add Gemini API Key →"}
              </span>
            </button>
          </div>

          {/* Card 2: Cloudflare Workers AI */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 flex flex-col justify-between gap-4 hover:border-blue-400 dark:hover:border-blue-600 transition-colors">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Cloud className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Cloudflare Workers AI
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                        apiConfig.totalCloudflareAccounts > 0
                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                          : "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                      }`}
                    >
                      {apiConfig.cloudflareAccounts.length}/
                      {apiConfig.maxPerProvider} Saved
                    </span>
                    {apiConfig.envCloudflareCount > 0 && (
                      <span className="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                        +{apiConfig.envCloudflareCount} Env Backup
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Generates 16:9 featured images (FLUX.1 Schnell / Lucid Origin) using
              Cloudflare&apos;s free 10,000 Neurons/day tier &mdash; no credit card
              needed.
            </p>

            <button
              type="button"
              disabled={cfFull}
              onClick={() => {
                setError("");
                setActiveForm((prev) =>
                  prev === "cloudflare" ? null : "cloudflare"
                );
              }}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>
                {activeForm === "cloudflare"
                  ? "Close Form"
                  : cfFull
                    ? `Limit Reached (${apiConfig.maxPerProvider}/${apiConfig.maxPerProvider})`
                    : "Add Workers AI Account →"}
              </span>
            </button>
          </div>
        </div>

        {/* Form: Add Gemini Key */}
        {activeForm === "gemini" && (
          <form
            onSubmit={handleAddGeminiKey}
            className="mt-6 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-4 animate-fade-slide"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Add Google Gemini API Key</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Create free keys from{" "}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 dark:text-blue-400 underline inline-flex items-center gap-0.5"
                  >
                    Google AI Studio <ExternalLink className="h-3 w-3" />
                  </a>
                  . Keys are verified before saving and rotated automatically on
                  429/quota limits.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveForm(null)}
                aria-label="Close Gemini form"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="gemini-label-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Nickname (Optional)
                </label>
                <input
                  id="gemini-label-input"
                  type="text"
                  maxLength={50}
                  value={geminiLabel}
                  onChange={(e) => setGeminiLabel(e.target.value)}
                  placeholder="e.g. Primary Gmail Key"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="gemini-key-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Gemini API Key <span className="text-blue-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="gemini-key-input"
                    type={showGeminiKey ? "text" : "password"}
                    required
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder="AIzaSy..."
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-11 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey((v) => !v)}
                    aria-label={showGeminiKey ? "Hide API key" : "Show API key"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showGeminiKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {saving ? "Verifying & Saving..." : "Verify & Save Gemini Key"}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Form: Add Cloudflare Workers AI */}
        {activeForm === "cloudflare" && (
          <form
            onSubmit={handleAddCloudflareAccount}
            className="mt-6 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-4 animate-fade-slide"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Cloud className="h-4 w-4 text-orange-500" />
                  <span>Connect Cloudflare Workers AI Account</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  In{" "}
                  <a
                    href="https://dash.cloudflare.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 dark:text-blue-400 underline inline-flex items-center gap-0.5"
                  >
                    Cloudflare Dashboard <ExternalLink className="h-3 w-3" />
                  </a>{" "}
                  &rarr; <strong>AI &rarr; Workers AI</strong>, copy your{" "}
                  <strong>Account ID</strong> and create a{" "}
                  <strong>Workers AI API Token</strong> (Account &rarr; Workers AI:
                  Read &amp; Edit/Run).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveForm(null)}
                aria-label="Close Cloudflare form"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="cf-account-id-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Cloudflare Account ID <span className="text-blue-600">*</span>
                </label>
                <input
                  id="cf-account-id-input"
                  type="text"
                  required
                  value={cfAccountId}
                  onChange={(e) => setCfAccountId(e.target.value)}
                  placeholder="32-character Account ID (e.g. a1b2c3d4...)"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cf-token-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Workers AI API Token <span className="text-blue-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="cf-token-input"
                    type={showCfToken ? "text" : "password"}
                    required
                    value={cfApiToken}
                    onChange={(e) => setCfApiToken(e.target.value)}
                    placeholder="Cloudflare API Bearer Token"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3.5 pr-11 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCfToken((v) => !v)}
                    aria-label={showCfToken ? "Hide API token" : "Show API token"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showCfToken ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="cf-label-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Account Nickname (Optional)
                </label>
                <input
                  id="cf-label-input"
                  type="text"
                  maxLength={50}
                  value={cfLabel}
                  onChange={(e) => setCfLabel(e.target.value)}
                  placeholder="e.g. Cloudflare Free #1"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="cf-model-select"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Preferred Image Model
                </label>
                <select
                  id="cf-model-select"
                  value={cfModel}
                  onChange={(e) => setCfModel(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                >
                  {CLOUDFLARE_MODEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 min-h-[42px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {saving
                    ? "Verifying & Saving..."
                    : "Verify & Save Workers AI"}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Saved Pools Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gemini Key Rotation Pool */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu
                className="h-4 w-4 text-blue-600 dark:text-blue-400"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Gemini Text &amp; Research Pool ({apiConfig.geminiKeys.length}/
                {apiConfig.maxPerProvider})
              </h3>
            </div>
            {apiConfig.envGeminiKeyCount > 0 && (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                +{apiConfig.envGeminiKeyCount} via Vercel Env
              </span>
            )}
          </div>

          {apiConfig.geminiKeys.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {apiConfig.envGeminiKeyCount > 0 ? (
                <>
                  Using{" "}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {apiConfig.envGeminiKeyCount} Gemini API key(s)
                  </strong>{" "}
                  from environment variables. You can add up to{" "}
                  {apiConfig.maxPerProvider} extra failover keys right here
                  without touching Vercel settings.
                </>
              ) : (
                "No Gemini keys saved yet. Click 'Add Gemini API Key' above to connect up to 10 keys."
              )}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {apiConfig.geminiKeys.map((item, idx) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                        Slot #{idx + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {item.label}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                      {item.maskedKey}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        handleTestCredential("gemini", item.id, item.label)
                      }
                      className="inline-flex items-center gap-1 min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      {busyId === `test:${item.id}` ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      Test
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        handleRemoveCredential("gemini", item.id, item.label)
                      }
                      aria-label={`Remove ${item.label}`}
                      className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-50 cursor-pointer"
                    >
                      {busyId === `del:${item.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Cloudflare Workers AI Rotation Pool */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ImageIcon
                className="h-4 w-4 text-orange-500"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Cloudflare Workers AI Image Pool (
                {apiConfig.cloudflareAccounts.length}/
                {apiConfig.maxPerProvider})
              </h3>
            </div>
            {apiConfig.envCloudflareCount > 0 && (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                +{apiConfig.envCloudflareCount} via Vercel Env
              </span>
            )}
          </div>

          {apiConfig.cloudflareAccounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {apiConfig.envCloudflareCount > 0 ? (
                <>
                  Using{" "}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {apiConfig.envCloudflareCount} Cloudflare account(s)
                  </strong>{" "}
                  from environment variables. Add up to{" "}
                  {apiConfig.maxPerProvider} accounts here for automatic
                  10,000-neuron/day failover.
                </>
              ) : (
                "No Workers AI accounts connected yet. Add your first free Cloudflare Account ID + API Token above so featured images generate reliably instead of hitting Gemini Free Tier image limits."
              )}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {apiConfig.cloudflareAccounts.map((item, idx) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center rounded-md bg-orange-50 dark:bg-orange-950/60 border border-orange-200 dark:border-orange-800 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 dark:text-orange-300">
                        Slot #{idx + 1}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {item.label}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 truncate max-w-[260px]">
                      ID: {item.accountId.slice(0, 8)}… &bull; {item.maskedToken}
                    </p>
                    {item.model && (
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 truncate max-w-[260px]">
                        Model: {item.model.split("/").pop()}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        handleTestCredential("cloudflare", item.id, item.label)
                      }
                      className="inline-flex items-center gap-1 min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      {busyId === `test:${item.id}` ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      Test
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() =>
                        handleRemoveCredential(
                          "cloudflare",
                          item.id,
                          item.label
                        )
                      }
                      aria-label={`Remove ${item.label}`}
                      className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-lg border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-50 cursor-pointer"
                    >
                      {busyId === `del:${item.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
