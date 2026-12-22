"use client";

import { useRef, useState } from "react";
import {
  CheckCircle2,
  Code2,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Tag,
  Upload,
  X,
} from "lucide-react";
import { getBlueskyTagsForArticle } from "@/lib/bluesky";
import type { ArticleRecord } from "@/lib/types";
import { resolveBloggerLabelRequirements } from "@/lib/validation";
import { BlueskyButterflyIcon } from "./AccountsPanel";

interface ArticlePreviewPanelProps {
  article: ArticleRecord | null;
  bloggerConnected: boolean;
  bloggerBlogName?: string;
  blueskyConnected: boolean;
  blueskyHandle?: string;
  onOpenAccounts: () => void;
  onUpdateArticle: (
    id: string,
    payload: {
      seoTitle: string;
      metaDescription: string;
      urlSlug: string;
      primaryKeyword: string;
      secondaryKeywords: string[];
      labels: string[];
      featuredImageUrl?: string;
      imageAltText: string;
      bodyHtml: string;
    }
  ) => Promise<void>;
  onRegenerateArticle: (id: string, instructions?: string) => Promise<void>;
  onRegenerateImage: (id: string, customPrompt?: string) => Promise<void>;
  onUploadImage: (id: string, file: File) => Promise<void>;
  onPublishToBlogger: (id: string, mode: "publish" | "draft") => Promise<void>;
  onGenerateBlueskyDraft: (id: string) => Promise<void>;
  onPostToBluesky: (id: string, text: string) => Promise<void>;
}

type PreviewTab = "preview" | "edit" | "seo";

export function ArticlePreviewPanel(props: ArticlePreviewPanelProps) {
  if (!props.article) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/60 p-10 text-center transition-colors">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
          <FileText className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Article Preview &amp; Approval Workspace
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto mt-2 leading-relaxed">
          Select a category in News Hub to write a fresh story, or choose a
          saved article from History to review its content, featured image, SEO
          metadata, and Blogger labels before publishing.
        </p>
      </section>
    );
  }

  return (
    <ArticlePreviewWorkspace
      key={`${props.article.id}-${props.article.updatedAt}`}
      {...props}
      article={props.article}
    />
  );
}

function ArticlePreviewWorkspace({
  article,
  bloggerConnected,
  bloggerBlogName,
  blueskyConnected,
  blueskyHandle,
  onOpenAccounts,
  onUpdateArticle,
  onRegenerateArticle,
  onRegenerateImage,
  onUploadImage,
  onPublishToBlogger,
  onGenerateBlueskyDraft,
  onPostToBluesky,
}: Omit<ArticlePreviewPanelProps, "article"> & { article: ArticleRecord }) {
  const [activeTab, setActiveTab] = useState<PreviewTab>("preview");
  const [busyAction, setBusyAction] = useState<
    | null
    | "regen-article"
    | "regen-image"
    | "upload-image"
    | "save-edit"
    | "publish"
    | "draft"
    | "bsky-draft"
    | "bsky-post"
  >(null);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  // Optional custom prompt controls
  const [showImagePromptBox, setShowImagePromptBox] = useState(false);
  const [customImagePrompt, setCustomImagePrompt] = useState(article.imagePrompt);

  // Bluesky promotion text initialized from saved draft or sensible fallback
  const [blueskyText, setBlueskyText] = useState(() => {
    if (article.blueskyPostText) return article.blueskyPostText;
    const urlPart = article.bloggerUrl ? `\n\nRead full article 👇\n${article.bloggerUrl}` : "";
    const tagPart = `\n\n${getBlueskyTagsForArticle(article)}`;
    return `${article.seo.seoTitle}${urlPart}${tagPart}`;
  });

  // Edit state initialized cleanly from props on key change
  const [editTitle, setEditTitle] = useState(article.seo.seoTitle);
  const [editMeta, setEditMeta] = useState(article.seo.metaDescription);
  const [editSlug, setEditSlug] = useState(article.seo.urlSlug);
  const [editPrimaryKw, setEditPrimaryKw] = useState(article.seo.primaryKeyword);
  const [editSecondaryKw, setEditSecondaryKw] = useState(
    article.seo.secondaryKeywords.join(", ")
  );
  const [editLabels, setEditLabels] = useState(article.seo.labels.join(", "));
  const [editFeaturedImageUrl, setEditFeaturedImageUrl] = useState(
    article.featuredImageUrl
  );
  const [editAltText, setEditAltText] = useState(article.seo.imageAltText);
  const [editBodyHtml, setEditBodyHtml] = useState(article.bodyHtml);

  const publishDialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function handleSaveEdits(e: React.FormEvent) {
    e.preventDefault();
    setActionError("");
    setActionSuccess("");
    setBusyAction("save-edit");
    try {
      const secondaryKeywords = editSecondaryKw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const labels = editLabels
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      await onUpdateArticle(article.id, {
        seoTitle: editTitle.trim(),
        metaDescription: editMeta.trim(),
        urlSlug: editSlug.trim(),
        primaryKeyword: editPrimaryKw.trim(),
        secondaryKeywords,
        labels,
        featuredImageUrl: editFeaturedImageUrl.trim(),
        imageAltText: editAltText.trim(),
        bodyHtml: editBodyHtml,
      });
      setActionSuccess("Draft edits saved.");
      setActiveTab("preview");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to save article edits."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRegenerateArticleClick() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("regen-article");
    try {
      await onRegenerateArticle(article.id);
      setActionSuccess("Article text and SEO metadata regenerated.");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to regenerate article."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRegenerateImageClick(useCustomPrompt: boolean) {
    setActionError("");
    setActionSuccess("");
    setBusyAction("regen-image");
    try {
      await onRegenerateImage(
        article.id,
        useCustomPrompt ? customImagePrompt : undefined
      );
      setShowImagePromptBox(false);
      setActionSuccess(
        "New 16:9 featured image generated and uploaded to Cloudinary."
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to regenerate image."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImageFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setActionError("");
    setActionSuccess("");
    setBusyAction("upload-image");
    try {
      await onUploadImage(article.id, file);
      setShowImagePromptBox(false);
      setActionSuccess(
        "Featured image uploaded to Cloudinary and embedded into your article!"
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Failed to upload image to Cloudinary."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePublishAction(mode: "publish" | "draft") {
    publishDialogRef.current?.close();
    setActionError("");
    setActionSuccess("");
    setBusyAction(mode === "publish" ? "publish" : "draft");
    try {
      await onPublishToBlogger(article.id, mode);
      setActionSuccess(
        mode === "publish"
          ? `Article published live to Quant Post under ${mandatoryLabel}!`
          : "Article saved as a Blogger draft in Quant Post."
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to publish to Blogger."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateBlueskyHook() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("bsky-draft");
    try {
      await onGenerateBlueskyDraft(article.id);
      setActionSuccess("Generated US-audience Bluesky hook with your blog link.");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to generate Bluesky hook."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePostBluesky() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("bsky-post");
    try {
      await onPostToBluesky(article.id, blueskyText);
      setActionSuccess("Posted to Bluesky with your featured image and blog link!");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to publish to Bluesky."
      );
    } finally {
      setBusyAction(null);
    }
  }

  const blueskyCharCount = Array.from(blueskyText.trim()).length;

  const isBusy = busyAction !== null;
  const labelReqs = resolveBloggerLabelRequirements({
    contentType: article.contentType,
    newsCategory: article.newsCategory,
    newsSubcategory: article.newsSubcategory,
  });
  const mandatoryLabel = labelReqs.primaryLabel;
  const isNews = article.contentType !== "ai-tools";

  return (
    <section
      aria-labelledby="preview-article-title"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden animate-fade-slide transition-colors"
    >
      {/* Top Action Toolbar */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-6 py-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <StatusBadge status={article.status} />
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <Tag className="h-3 w-3" aria-hidden="true" />
                {mandatoryLabel}
              </span>
              {labelReqs.requiredLabels.map((extra) => (
                <span
                  key={extra}
                  className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300"
                >
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {extra}
                </span>
              ))}
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isNews ? "Story:" : "Tool:"}{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  {article.toolName}
                </strong>
              </span>
            </div>
            <h2
              id="preview-article-title"
              className="text-xl font-bold text-slate-900 dark:text-slate-100 leading-snug"
            >
              {article.seo.seoTitle}
            </h2>
          </div>

          {article.bloggerUrl && (
            <a
              href={article.bloggerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors shrink-0"
            >
              <span>View on Blogger</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Tabs */}
          <div
            role="tablist"
            aria-label="Article workspace views"
            className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "preview"}
              onClick={() => setActiveTab("preview")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "preview"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Preview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "edit"}
              onClick={() => setActiveTab("edit")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "edit"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Article
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "seo"}
              onClick={() => setActiveTab("seo")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === "seo"
                  ? "bg-blue-600 text-white"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              SEO &amp; HTML
            </button>
          </div>

          {/* Primary Workflow Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleRegenerateArticleClick}
              className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === "regen-article" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Regenerate Article
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => setShowImagePromptBox((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === "regen-image" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Regenerate Image
            </button>

            <button
              type="button"
              disabled={isBusy || !bloggerConnected}
              onClick={() => handlePublishAction("draft")}
              title={
                bloggerConnected
                  ? "Save as a draft in Blogger (not publicly visible)"
                  : "Connect Blogger API first"
              }
              className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === "draft" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save Blogger Draft
            </button>

            <button
              type="button"
              disabled={isBusy || !bloggerConnected}
              onClick={() => publishDialogRef.current?.showModal()}
              title={
                bloggerConnected
                  ? "Review and confirm before publishing live to Blogger"
                  : "Connect Blogger API first"
              }
              className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              {busyAction === "publish" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Publish to Blogger
            </button>
          </div>
        </div>

        {/* Optional Regenerate Image Box */}
        {showImagePromptBox && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 p-4 space-y-3 animate-fade-slide">
            <div className="flex items-center justify-between">
              <label
                htmlFor="custom-image-prompt"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Image Art Direction Prompt (16:9 Editorial, Zero Text)
              </label>
              <button
                type="button"
                onClick={() => setShowImagePromptBox(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Close image prompt box"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <textarea
              id="custom-image-prompt"
              rows={2}
              value={customImagePrompt}
              onChange={(e) => setCustomImagePrompt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleRegenerateImageClick(true)}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Generate &amp; Upload New Image
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleRegenerateImageClick(false)}
                className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Use Default Prompt
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload Image to Cloudinary
              </button>
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleImageFileChange}
          className="visually-hidden"
          aria-label="Upload featured image file to Cloudinary"
        />

        {/* Action Feedback Banners */}
        {!article.featuredImageUrl && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-1 flex-1 min-w-[240px]">
              <p className="font-semibold">
                Featured Image Not Added Yet
              </p>
              <p>
                {article.errorMessage ||
                  "Click 'Regenerate Image' (requires Gemini billing) or upload an image file directly to Cloudinary."}
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {busyAction === "upload-image" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Upload Image to Cloudinary
            </button>
          </div>
        )}
        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
          >
            {actionError}
          </div>
        )}
        {actionSuccess && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{actionSuccess}</span>
          </div>
        )}
      </div>

      {/* Tab Content */}
      <div className="p-6">
        {activeTab === "preview" && (
          <div className="space-y-6">
            {/* SEO Quick Summary Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                  Meta Description
                </p>
                <p className="text-slate-800 dark:text-slate-200 mt-1 leading-relaxed">
                  {article.seo.metaDescription}
                </p>
              </div>
              <div className="space-y-2">
                <div>
                  <p className="font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                    URL Slug &amp; Focus Keyword
                  </p>
                  <p className="text-slate-800 dark:text-slate-200 mt-0.5 font-mono text-[11px]">
                    /{article.seo.urlSlug} &bull;{" "}
                    <span className="font-sans font-semibold text-blue-700 dark:text-blue-400">
                      {article.seo.primaryKeyword}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px] mb-1">
                    Blogger Labels
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {article.seo.labels.map((label) => (
                      <span
                        key={label}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                          label.toLowerCase() === mandatoryLabel.toLowerCase()
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Rendered Blogger HTML Preview (kept on light paper canvas so inline Blogger styles render accurately) */}
            <div className="blogger-preview-paper rounded-2xl border border-slate-200 dark:border-slate-700 p-5 sm:p-8 shadow-xs">
              <div
                className="article-prose max-w-none"
                dangerouslySetInnerHTML={{ __html: article.bloggerHtml }}
              />
            </div>

            {/* Keywords & Sources Footer */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  Secondary SEO Keywords
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {article.seo.secondaryKeywords.map((kw) => (
                    <span
                      key={kw}
                      className="rounded-md bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-200 font-medium"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
                  Verified Grounding Sources ({article.sources.length})
                </h3>
                {article.sources.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">
                    No external links recorded for this run.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {article.sources.map((src) => (
                      <li key={src.url} className="truncate">
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Bluesky US Traffic Promotion Card */}
            <div className="rounded-2xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/40 dark:bg-sky-950/20 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0">
                    <BlueskyButterflyIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Promote on Bluesky (US Audience)
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {blueskyConnected
                        ? `Posting as @${blueskyHandle} with your featured image + clickable blog link.`
                        : "Connect your Bluesky handle in Accounts to share articles and drive US traffic."}
                    </p>
                  </div>
                </div>

                {article.blueskyPostUrl && (
                  <a
                    href={article.blueskyPostUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[36px] rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                  >
                    <span>View on Bluesky</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              {!article.bloggerUrl && (
                <p className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  Tip: Publish this article to Blogger first so the live Quant Post
                  article URL is automatically included in your Bluesky post.
                </p>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="bluesky-hook-textarea"
                    className="font-semibold text-slate-800 dark:text-slate-200"
                  >
                    Bluesky Post Caption (Hook + Short Teaser + Blog Link)
                  </label>
                  <span
                    className={`font-mono font-semibold ${
                      blueskyCharCount > 300
                        ? "text-red-600 dark:text-red-400"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {blueskyCharCount} / 300
                  </span>
                </div>

                <textarea
                  id="bluesky-hook-textarea"
                  rows={5}
                  value={blueskyText}
                  onChange={(e) => setBlueskyText(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  {article.featuredImageUrl ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1">
                      <ImageIcon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      <span>Featured image will be attached</span>
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-300">
                      No featured image attached (text + link will post)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleGenerateBlueskyHook}
                    className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {busyAction === "bsky-draft" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    )}
                    <span>Generate US Hook</span>
                  </button>

                  {blueskyConnected ? (
                    <button
                      type="button"
                      disabled={isBusy || blueskyCharCount === 0 || blueskyCharCount > 300}
                      onClick={handlePostBluesky}
                      className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === "bsky-post" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <BlueskyButterflyIcon className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {article.blueskyPostUrl ? "Post Again to Bluesky" : "Post to Bluesky"}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenAccounts}
                      className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                    >
                      <BlueskyButterflyIcon className="h-3.5 w-3.5" />
                      <span>Connect Bluesky in Accounts</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "edit" && (
          <form onSubmit={handleSaveEdits} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="edit-seo-title"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Article Title
                </label>
                <input
                  id="edit-seo-title"
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-url-slug"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  URL Slug
                </label>
                <input
                  id="edit-url-slug"
                  type="text"
                  required
                  value={editSlug}
                  onChange={(e) => setEditSlug(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-meta-desc"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
              >
                Meta Description ({editMeta.length} chars)
              </label>
              <textarea
                id="edit-meta-desc"
                rows={2}
                required
                value={editMeta}
                onChange={(e) => setEditMeta(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="edit-primary-kw"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Primary Focus Keyword
                </label>
                <input
                  id="edit-primary-kw"
                  type="text"
                  required
                  value={editPrimaryKw}
                  onChange={(e) => setEditPrimaryKw(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-image-alt"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Featured Image Alt Text
                </label>
                <input
                  id="edit-image-alt"
                  type="text"
                  required
                  value={editAltText}
                  onChange={(e) => setEditAltText(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="edit-secondary-kw"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Secondary Keywords (comma-separated)
                </label>
                <input
                  id="edit-secondary-kw"
                  type="text"
                  value={editSecondaryKw}
                  onChange={(e) => setEditSecondaryKw(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-labels"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
                >
                  Blogger Labels (comma-separated — {mandatoryLabel} always kept)
                </label>
                <input
                  id="edit-labels"
                  type="text"
                  value={editLabels}
                  onChange={(e) => setEditLabels(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-featured-image-url"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
              >
                Featured Image HTTPS URL (Optional manual override)
              </label>
              <input
                id="edit-featured-image-url"
                type="url"
                value={editFeaturedImageUrl}
                onChange={(e) => setEditFeaturedImageUrl(e.target.value)}
                placeholder="https://res.cloudinary.com/..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="edit-body-html"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
              >
                Article HTML Body (Keep{" "}
                <code className="font-mono text-blue-600 dark:text-blue-400">
                  {"{{YOUTUBE_VIDEO_EMBED}}"}
                </code>{" "}
                where your video appears)
              </label>
              <textarea
                id="edit-body-html"
                rows={16}
                required
                value={editBodyHtml}
                onChange={(e) => setEditBodyHtml(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-3 text-xs font-mono text-slate-900 dark:text-slate-100 leading-relaxed focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActiveTab("preview")}
                className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {busyAction === "save-edit" ? "Saving..." : "Save Draft Changes"}
              </button>
            </div>
          </form>
        )}

        {activeTab === "seo" && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Cloudinary Hosted Image
                </h3>
                <p className="text-slate-600 dark:text-slate-300 break-all font-mono text-[11px]">
                  {article.featuredImageUrl}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong>Alt Text:</strong> {article.seo.imageAltText}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                  Internal Linking Suggestions
                </h3>
                {article.seo.internalLinkSuggestions.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">None generated.</p>
                ) : (
                  <ul className="space-y-2">
                    {article.seo.internalLinkSuggestions.map((link, idx) => (
                      <li key={idx} className="text-slate-700 dark:text-slate-300">
                        <span className="font-semibold text-blue-700 dark:text-blue-400">
                          &ldquo;{link.anchorText}&rdquo;
                        </span>{" "}
                        &rarr; {link.suggestedTopic} (
                        <code className="font-mono text-[11px]">
                          /{link.suggestedSlug}
                        </code>
                        )
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm mb-2">
                Complete Blogger HTML Output
              </h3>
              <pre className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 dark:bg-slate-950 text-slate-100 p-4 overflow-x-auto text-[11px] leading-relaxed max-h-[380px]">
                {article.bloggerHtml}
              </pre>
            </div>
          </div>
        )}
      </div>

      {/* Explicit Approval Modal Dialog before Publishing Live */}
      <dialog
        ref={publishDialogRef}
        aria-labelledby="confirm-publish-title"
        className="m-auto w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-6 shadow-xl backdrop:bg-slate-900/40 dark:backdrop:bg-black/70"
      >
        <h3
          id="confirm-publish-title"
          className="text-lg font-bold text-slate-900 dark:text-slate-100"
        >
          Confirm Publish to Blogger
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
          You are about to publish{" "}
          <strong className="text-slate-900 dark:text-slate-100">{article.seo.seoTitle}</strong>{" "}
          live to{" "}
          <strong className="text-slate-900 dark:text-slate-100">
            {bloggerBlogName || "Quant Post"}
          </strong>
          .
        </p>

        <div className="mt-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 p-3.5 text-xs text-blue-900 dark:text-blue-200 space-y-1">
          <p>
            <strong>Category Label:</strong> {article.seo.labels.join(", ")}
          </p>
          {article.youtubeVideoId && (
            <p>
              <strong>YouTube Embed ID:</strong>{" "}
              <code className="font-mono">{article.youtubeVideoId}</code>
            </p>
          )}
          <p>
            <strong>Isolation:</strong> Existing AlphaPost.io posts will not be
            modified or interrupted.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => publishDialogRef.current?.close()}
            className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handlePublishAction("publish")}
            className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            Approve &amp; Publish Live
          </button>
        </div>
      </dialog>
    </section>
  );
}

function StatusBadge({ status }: { status: ArticleRecord["status"] }) {
  const styles: Record<ArticleRecord["status"], string> = {
    ready: "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    draft: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
    blogger_draft: "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800",
    published: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    failed: "bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
  };
  const labels: Record<ArticleRecord["status"], string> = {
    ready: "Ready for Approval",
    draft: "Local Draft",
    blogger_draft: "Saved as Blogger Draft",
    published: "Published on Blogger",
    failed: "Publish Failed",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}
