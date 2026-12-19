"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Sparkles,
  Video,
  Wand2,
} from "lucide-react";
import { extractYouTubeVideoId } from "@/lib/youtube";
import type { ArticleStatus } from "@/lib/types";

export interface DuplicateMatch {
  id: string;
  toolName: string;
  title: string;
  status: ArticleStatus;
  bloggerUrl?: string;
  createdAt: string;
}

interface ArticleGeneratorFormProps {
  isGenerating: boolean;
  duplicates: DuplicateMatch[];
  onGenerate: (values: {
    toolName: string;
    youtubeUrl: string;
    additionalInstructions: string;
    allowDuplicate: boolean;
  }) => void;
  onSelectExisting: (id: string) => void;
  onDismissDuplicates: () => void;
}

export function ArticleGeneratorForm({
  isGenerating,
  duplicates,
  onGenerate,
  onSelectExisting,
  onDismissDuplicates,
}: ArticleGeneratorFormProps) {
  const [toolName, setToolName] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");

  const [toolError, setToolError] = useState("");
  const [youtubeError, setYoutubeError] = useState("");

  const detectedVideoId = youtubeUrl.trim()
    ? extractYouTubeVideoId(youtubeUrl)
    : null;

  function validateToolName(value: string): string {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      return "Enter the AI tool name (at least 2 characters).";
    }
    return "";
  }

  function validateYoutubeUrl(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
      return "Enter your YouTube video URL for this AI tool.";
    }
    if (!extractYouTubeVideoId(trimmed)) {
      return "Enter a valid YouTube link (e.g. https://www.youtube.com/watch?v=... or https://youtu.be/...).";
    }
    return "";
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const tErr = validateToolName(toolName);
    const yErr = validateYoutubeUrl(youtubeUrl);
    setToolError(tErr);
    setYoutubeError(yErr);

    if (tErr) {
      document.getElementById("tool-name-input")?.focus();
      return;
    }
    if (yErr) {
      document.getElementById("youtube-url-input")?.focus();
      return;
    }

    onGenerate({
      toolName: toolName.trim(),
      youtubeUrl: youtubeUrl.trim(),
      additionalInstructions: additionalInstructions.trim(),
      allowDuplicate: false,
    });
  }

  return (
    <section
      aria-labelledby="create-article-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition-colors"
    >
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            New AI Tools Article
          </span>
          <h2
            id="create-article-heading"
            className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1"
          >
            Create &amp; Review Blog Post
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Enter just three details. Gemini researches the tool, drafts a
            US/UK editorial guide, generates a 16:9 image, and prepares everything
            for your approval.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* 1. AI Tool Name */}
        <div>
          <label
            htmlFor="tool-name-input"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
          >
            1. AI Tool Name <span className="text-blue-600 dark:text-blue-400">*</span>
          </label>
          <p id="tool-name-hint" className="text-xs text-slate-500 dark:text-slate-400 mb-2">
            Example: ElevenLabs, Perplexity Pro, Runway Gen-3, Cursor AI
          </p>
          <input
            id="tool-name-input"
            name="toolName"
            type="text"
            required
            disabled={isGenerating}
            value={toolName}
            onChange={(e) => {
              setToolName(e.target.value);
              if (toolError) setToolError("");
              if (duplicates.length > 0) onDismissDuplicates();
            }}
            onBlur={() => {
              if (toolName.trim().length > 0) {
                setToolError(validateToolName(toolName));
              }
            }}
            aria-invalid={toolError ? "true" : "false"}
            aria-describedby={
              toolError ? "tool-name-hint tool-name-error" : "tool-name-hint"
            }
            placeholder="e.g. ElevenLabs"
            className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-500"
          />
          {toolError && (
            <p
              id="tool-name-error"
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400 font-medium"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{toolError}</span>
            </p>
          )}
        </div>

        {/* 2. YouTube Video URL */}
        <div>
          <label
            htmlFor="youtube-url-input"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
          >
            2. YouTube Video URL <span className="text-blue-600 dark:text-blue-400">*</span>
          </label>
          <p id="youtube-url-hint" className="text-xs text-slate-500 dark:text-slate-400 mb-2">
            Your exact YouTube tutorial link — never replaced or swapped.
          </p>
          <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
              <Video className="h-4 w-4" aria-hidden="true" />
            </div>
            <input
              id="youtube-url-input"
              name="youtubeUrl"
              type="url"
              required
              disabled={isGenerating}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={youtubeUrl}
              onChange={(e) => {
                setYoutubeUrl(e.target.value);
                if (youtubeError) setYoutubeError("");
                if (duplicates.length > 0) onDismissDuplicates();
              }}
              onBlur={() => {
                if (youtubeUrl.trim().length > 0) {
                  setYoutubeError(validateYoutubeUrl(youtubeUrl));
                }
              }}
              aria-invalid={youtubeError ? "true" : "false"}
              aria-describedby={
                youtubeError
                  ? "youtube-url-hint youtube-url-error"
                  : "youtube-url-hint"
              }
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-4 py-2.5 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-500"
            />
          </div>
          {detectedVideoId && !youtubeError && (
            <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 text-xs font-medium text-blue-800 dark:text-blue-200">
              <Video className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>
                Verified Video ID:{" "}
                <code className="font-mono font-semibold">{detectedVideoId}</code>
              </span>
            </div>
          )}
          {youtubeError && (
            <p
              id="youtube-url-error"
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400 font-medium"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{youtubeError}</span>
            </p>
          )}
        </div>

        {/* 3. Additional Instructions */}
        <div>
          <label
            htmlFor="instructions-input"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
          >
            3. Additional Instructions{" "}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(Optional)</span>
          </label>
          <p id="instructions-hint" className="text-xs text-slate-500 dark:text-slate-400 mb-2">
            Specify focus areas, target audience angle, or points covered in
            your video.
          </p>
          <textarea
            id="instructions-input"
            name="additionalInstructions"
            rows={3}
            disabled={isGenerating}
            value={additionalInstructions}
            onChange={(e) => setAdditionalInstructions(e.target.value)}
            aria-describedby="instructions-hint"
            placeholder="e.g. Focus on the new voice cloning workflow and creator pricing tiers for UK/US podcasters."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 transition-colors focus:border-blue-600 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-500"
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
                  Duplicate Article Detected
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                  You already have an article for this AI tool or YouTube video.
                  Review the existing entry below or generate a fresh version.
                </p>
              </div>
            </div>

            <ul className="space-y-1.5">
              {duplicates.map((dup) => (
                <li
                  key={dup.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {dup.title}
                    </span>
                    <span className="ml-2 uppercase tracking-wide text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      ({dup.status.replace("_", " ")})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectExisting(dup.id)}
                    className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                  >
                    Open Existing
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  onGenerate({
                    toolName: toolName.trim(),
                    youtubeUrl: youtubeUrl.trim(),
                    additionalInstructions: additionalInstructions.trim(),
                    allowDuplicate: true,
                  })
                }
                className="min-h-[40px] rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 transition-colors cursor-pointer"
              >
                Generate New Article Anyway
              </button>
              <button
                type="button"
                onClick={onDismissDuplicates}
                className="min-h-[40px] rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isGenerating}
          className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>
            {isGenerating ? "Generating Article..." : "Generate Article"}
          </span>
        </button>
      </form>
    </section>
  );
}
