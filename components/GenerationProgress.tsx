"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Circle,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { GENERATION_STAGES, type GenerationStageId } from "@/lib/types";

interface GenerationProgressProps {
  activeStage: GenerationStageId | null;
  completedStages: GenerationStageId[];
  statusMessage: string;
  warningMessage?: string;
  errorMessage: string;
  isGenerating: boolean;
  onRetry?: () => void;
}

export function GenerationProgress({
  activeStage,
  completedStages,
  statusMessage,
  warningMessage,
  errorMessage,
  isGenerating,
  onRetry,
}: GenerationProgressProps) {
  if (
    !isGenerating &&
    !activeStage &&
    !errorMessage &&
    !warningMessage &&
    completedStages.length === 0
  ) {
    return null;
  }

  return (
    <section
      aria-labelledby="progress-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm animate-fade-slide space-y-4 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2
            id="progress-heading"
            className="text-base font-bold text-slate-900 dark:text-slate-100"
          >
            Generation Pipeline
          </h2>
          {statusMessage && (
            <p
              className="text-xs text-blue-700 dark:text-blue-300 font-medium mt-0.5"
              aria-live="polite"
            >
              {statusMessage}
            </p>
          )}
        </div>
        {isGenerating && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 dark:bg-blue-950/60 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Processing
          </span>
        )}
      </div>

      {/* Top Error / Warning Banners so users never miss them without scrolling */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-4 flex flex-col gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-red-900 dark:text-red-200">
                Generation Interrupted
              </p>
              <p className="text-xs text-red-700 dark:text-red-300 mt-1 break-words leading-relaxed">
                {errorMessage}
              </p>
            </div>
          </div>
          {onRetry && (
            <div>
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Generation
              </button>
            </div>
          )}
        </div>
      )}

      {warningMessage && !errorMessage && (() => {
        const lower = warningMessage.toLowerCase();
        const isReviewOnly =
          lower.includes("needs review") &&
          !lower.includes("image") &&
          !lower.includes("workers ai") &&
          !lower.includes("cloudinary");
        const isBoth = lower.includes("needs review") && !isReviewOnly;
        const heading = isBoth
          ? "Draft Saved — Image & Review Needed"
          : isReviewOnly
            ? "Draft Saved — Human Review Recommended"
            : "Article Saved — Featured Image Pending";

        return (
          <div
            role="status"
            className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-4 flex items-start gap-2.5"
          >
            <AlertTriangle
              className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {heading}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-1 break-words leading-relaxed">
                {warningMessage}
              </p>
            </div>
          </div>
        );
      })()}

      <ol className="space-y-2.5" aria-label="Article generation stages">
        {GENERATION_STAGES.map((stage) => {
          const isCompleted = completedStages.includes(stage.id);
          const isCurrent = activeStage === stage.id && isGenerating;
          const isFailed = activeStage === stage.id && Boolean(errorMessage);

          return (
            <li
              key={stage.id}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                isFailed
                  ? "border-red-200 dark:border-red-800 bg-red-50/70 dark:bg-red-950/40"
                  : isCurrent
                    ? "border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/40"
                    : isCompleted
                      ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30"
                      : "border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50"
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isFailed ? (
                  <AlertCircle
                    className="h-4 w-4 text-red-600 dark:text-red-400"
                    aria-hidden="true"
                  />
                ) : isCompleted ? (
                  <CheckCircle2
                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                ) : isCurrent ? (
                  <Loader2
                    className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="h-4 w-4 text-slate-300 dark:text-slate-600"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-semibold ${
                      isFailed
                        ? "text-red-800 dark:text-red-200"
                        : isCurrent
                          ? "text-blue-900 dark:text-blue-200"
                          : isCompleted
                            ? "text-slate-900 dark:text-slate-100"
                            : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {stage.stepNumber}. {stage.label}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {stage.description}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
