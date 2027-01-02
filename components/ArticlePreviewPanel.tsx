"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  AtSign,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Tag,
  Upload,
  X,
} from "lucide-react";
import { buildFallbackBlueskyText, getBlueskyTagsForArticle } from "@/lib/bluesky";
import type {
  ArticleRecord,
  QualityCheckStatus,
  SocialPostAngle,
} from "@/lib/types";
import {
  SOCIAL_POST_ANGLES,
  buildTrackedArticleUrl,
  rewriteBlogUrlInSocialText,
} from "@/lib/utm";
import { resolveBloggerLabelRequirements } from "@/lib/validation";
import { BlueskyButterflyIcon } from "./AccountsPanel";

interface ArticlePreviewPanelProps {
  article: ArticleRecord | null;
  bloggerConnected: boolean;
  bloggerBlogName?: string;
  blueskyConnected: boolean;
  blueskyHandle?: string;
  mastodonConnected: boolean;
  mastodonHandle?: string;
  facebookConnected: boolean;
  facebookPageName?: string;
  telegramConnected: boolean;
  telegramChannelName?: string;
  telegramChannelUrl?: string;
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
  onPublishToBlogger: (
    id: string,
    mode: "publish" | "draft",
    confirmHumanReview?: boolean
  ) => Promise<void>;
  onGenerateBlueskyDraft: (id: string) => Promise<void>;
  onPostToBluesky: (id: string, text: string) => Promise<void>;
  onGenerateSocialDraft: (
    id: string,
    platform: "bluesky" | "mastodon" | "facebook" | "telegram",
    angle?: SocialPostAngle,
    includeUtm?: boolean
  ) => Promise<string>;
  onRefreshInternalLinks: (id: string) => Promise<{ addedCount: number }>;
  onRefreshRichResults: (
    id: string
  ) => Promise<{ faqCount: number; metricsCount: number }>;
  onPostToMastodon: (id: string, text: string) => Promise<void>;
  onPostToFacebook: (id: string, text: string) => Promise<void>;
  onPostToTelegram: (id: string, text?: string) => Promise<void>;
  onBroadcastSocial: (
    id: string,
    platforms: SocialPlatformTab[],
    options?: {
      angle?: SocialPostAngle;
      includeUtm?: boolean;
      texts?: Partial<Record<SocialPlatformTab, string>>;
    }
  ) => Promise<
    Array<{
      platform: SocialPlatformTab;
      ok: boolean;
      postUrl?: string;
      error?: string;
    }>
  >;
}

type PreviewTab = "preview" | "edit" | "seo";
type SocialPlatformTab = "bluesky" | "facebook" | "mastodon" | "telegram";
type BusyAction =
  | null
  | "regen-article"
  | "regen-image"
  | "upload-image"
  | "save-edit"
  | "refresh-links"
  | "refresh-rich-results"
  | "publish"
  | "draft"
  | "bsky-draft"
  | "bsky-post"
  | "social-draft"
  | "mastodon-post"
  | "facebook-post"
  | "telegram-post";

export function ArticlePreviewPanel(props: ArticlePreviewPanelProps) {
  const [feedback, setFeedback] = useState<{
    articleId: string;
    error: string;
    success: string;
  }>({ articleId: "", error: "", success: "" });
  const [busyState, setBusyState] = useState<{
    articleId: string;
    action: BusyAction;
  }>({ articleId: "", action: null });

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

  const currentId = props.article.id;
  const actionError = feedback.articleId === currentId ? feedback.error : "";
  const actionSuccess = feedback.articleId === currentId ? feedback.success : "";
  const busyAction = busyState.articleId === currentId ? busyState.action : null;

  return (
    <ArticlePreviewWorkspace
      key={`${props.article.id}-${props.article.updatedAt}-${props.telegramChannelUrl ?? ""}`}
      {...props}
      article={props.article}
      actionError={actionError}
      actionSuccess={actionSuccess}
      busyAction={busyAction}
      setActionError={(error) =>
        setFeedback((prev) => ({
          articleId: currentId,
          error,
          success: prev.articleId === currentId ? prev.success : "",
        }))
      }
      setActionSuccess={(success) =>
        setFeedback((prev) => ({
          articleId: currentId,
          error: prev.articleId === currentId ? prev.error : "",
          success,
        }))
      }
      setBusyAction={(action) =>
        setBusyState({ articleId: currentId, action })
      }
    />
  );
}

function buildDefaultBlueskyText(article: ArticleRecord, telegramChannelUrl?: string) {
  if (
    article.blueskyPostText &&
    Array.from(article.blueskyPostText.trim()).length <= 300
  ) {
    return article.blueskyPostText;
  }
  return buildFallbackBlueskyText(article, telegramChannelUrl, {
    angle: "breaking-alert",
    includeUtm: true,
  });
}

function buildDefaultFacebookText(article: ArticleRecord, telegramChannelUrl?: string) {
  if (article.facebookPostText) return article.facebookPostText;
  const trackedUrl = buildTrackedArticleUrl(article.bloggerUrl, {
    platform: "facebook",
    angle: "breaking-alert",
    slug: article.seo.urlSlug,
    category: article.newsCategory ?? article.contentType,
    includeUtm: true,
  });
  const urlPart = trackedUrl
    ? `\n\nRead the full story on Quant Post:\n${trackedUrl}`
    : "";
  const tgPart = telegramChannelUrl
    ? `\n\n📲 Want breaking updates the moment they drop? Join our Telegram channel:\n${telegramChannelUrl}`
    : "";
  const tagPart = `\n\n${getBlueskyTagsForArticle(article)}`;
  return `${article.seo.seoTitle}\n\n${article.seo.metaDescription}${urlPart}${tgPart}${tagPart}`;
}

function buildDefaultMastodonText(article: ArticleRecord, telegramChannelUrl?: string) {
  if (article.mastodonPostText) return article.mastodonPostText;
  const trackedUrl = buildTrackedArticleUrl(article.bloggerUrl, {
    platform: "mastodon",
    angle: "breaking-alert",
    slug: article.seo.urlSlug,
    category: article.newsCategory ?? article.contentType,
    includeUtm: true,
  });
  const urlPart = trackedUrl ? `\n\nRead more:\n${trackedUrl}` : "";
  const tgPart = telegramChannelUrl
    ? `\n\n⚡ Want breaking updates faster? Join our Telegram channel: ${telegramChannelUrl}`
    : "";
  const tagPart = `\n\n${getBlueskyTagsForArticle(article)}`;
  const suffix = `${urlPart}${tgPart}${tagPart}`;
  const maxBodyLen = Math.max(60, 495 - Array.from(suffix).length);
  const fullBody = `${article.seo.seoTitle}\n\n${article.seo.metaDescription}`;
  const trimmedBody =
    Array.from(fullBody).length > maxBodyLen
      ? Array.from(article.seo.seoTitle).length <= maxBodyLen
        ? article.seo.seoTitle
        : Array.from(article.seo.seoTitle).slice(0, maxBodyLen - 1).join("") + "…"
      : fullBody;
  return `${trimmedBody}${suffix}`.trim();
}

function buildDefaultTelegramText(article: ArticleRecord) {
  if (article.telegramPostText) return article.telegramPostText;
  const trackedUrl = buildTrackedArticleUrl(article.bloggerUrl, {
    platform: "telegram",
    angle: "breaking-alert",
    slug: article.seo.urlSlug,
    category: article.newsCategory ?? article.contentType,
    includeUtm: true,
  });
  const urlPart = trackedUrl
    ? `\n\nRead the full guide & report on Quant Post:\n${trackedUrl}`
    : "";
  const tagPart = `\n\n${getBlueskyTagsForArticle(article)}`;
  return `${article.seo.seoTitle}\n\n${article.seo.metaDescription}${urlPart}${tagPart}`.slice(
    0,
    1020
  );
}

function ArticlePreviewWorkspace({
  article,
  bloggerConnected,
  bloggerBlogName,
  blueskyConnected,
  blueskyHandle,
  mastodonConnected,
  mastodonHandle,
  facebookConnected,
  facebookPageName,
  telegramConnected,
  telegramChannelName,
  telegramChannelUrl,
  onOpenAccounts,
  onUpdateArticle,
  onRegenerateArticle,
  onRegenerateImage,
  onUploadImage,
  onPublishToBlogger,
  onPostToBluesky,
  onGenerateSocialDraft,
  onRefreshInternalLinks,
  onRefreshRichResults,
  onPostToMastodon,
  onPostToFacebook,
  onPostToTelegram,
  onBroadcastSocial,
  actionError,
  actionSuccess,
  busyAction,
  setActionError,
  setActionSuccess,
  setBusyAction,
}: Omit<ArticlePreviewPanelProps, "article"> & {
  article: ArticleRecord;
  actionError: string;
  actionSuccess: string;
  busyAction: BusyAction;
  setActionError: (error: string) => void;
  setActionSuccess: (success: string) => void;
  setBusyAction: (action: BusyAction) => void;
}) {
  const [activeTab, setActiveTab] = useState<PreviewTab>("preview");
  const [socialTab, setSocialTab] = useState<SocialPlatformTab>("bluesky");
  const [socialAngle, setSocialAngle] = useState<SocialPostAngle>("breaking-alert");
  const [includeUtm, setIncludeUtm] = useState(true);
  const [sharePlatforms, setSharePlatforms] = useState<{
    bluesky: boolean;
    facebook: boolean;
    mastodon: boolean;
    telegram: boolean;
  }>({
    bluesky: Boolean(blueskyConnected && !article.blueskyPostUrl),
    facebook: Boolean(facebookConnected && !article.facebookPostUrl),
    mastodon: Boolean(mastodonConnected && !article.mastodonPostUrl),
    telegram: Boolean(telegramConnected && !article.telegramPostUrl),
  });
  const [confirmHumanReview, setConfirmHumanReview] = useState(false);

  // Optional custom prompt controls
  const [showImagePromptBox, setShowImagePromptBox] = useState(false);
  const [customImagePrompt, setCustomImagePrompt] = useState(article.imagePrompt);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Social promotion text initialized from saved drafts or sensible fallbacks
  const [blueskyText, setBlueskyText] = useState(() =>
    buildDefaultBlueskyText(article, telegramChannelUrl)
  );
  const [facebookText, setFacebookText] = useState(() =>
    buildDefaultFacebookText(article, telegramChannelUrl)
  );
  const [mastodonText, setMastodonText] = useState(() =>
    buildDefaultMastodonText(article, telegramChannelUrl)
  );
  const [telegramText, setTelegramText] = useState(() =>
    buildDefaultTelegramText(article)
  );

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
      await onPublishToBlogger(article.id, mode, confirmHumanReview);

      if (mode === "publish") {
        const targetPlatforms: SocialPlatformTab[] = [];
        if (blueskyConnected && sharePlatforms.bluesky) targetPlatforms.push("bluesky");
        if (facebookConnected && sharePlatforms.facebook) targetPlatforms.push("facebook");
        if (mastodonConnected && sharePlatforms.mastodon) targetPlatforms.push("mastodon");
        if (telegramConnected && sharePlatforms.telegram) targetPlatforms.push("telegram");

        if (targetPlatforms.length > 0) {
          const platformNames: Record<SocialPlatformTab, string> = {
            bluesky: "Bluesky",
            facebook: "Facebook Page",
            mastodon: "Mastodon",
            telegram: "Telegram",
          };

          try {
            const results = await onBroadcastSocial(article.id, targetPlatforms, {
              angle: socialAngle,
              includeUtm,
            });
            const succeeded = results
              .filter((r) => r.ok)
              .map((r) => platformNames[r.platform]);
            const failed = results.filter((r) => !r.ok);

            if (succeeded.length > 0) {
              setActionSuccess(
                `Published live to Quant Post under ${mandatoryLabel} and shared to: ${succeeded.join(", ")}!`
              );
            } else {
              setActionSuccess(
                `Article published live to Quant Post under ${mandatoryLabel}!`
              );
            }

            if (failed.length > 0) {
              const failSummary = failed
                .map((f) => `${platformNames[f.platform]}: ${f.error ?? "Failed"}`)
                .join(" | ");
              setActionError(
                `Published to Blogger${
                  succeeded.length > 0 ? ` (${succeeded.join(", ")})` : ""
                }, but some social shares failed — ${failSummary}`
              );
            }
          } catch (socialErr) {
            const msg =
              socialErr instanceof Error
                ? socialErr.message
                : "Social broadcast failed.";
            setActionSuccess(
              `Article published live to Quant Post under ${mandatoryLabel}!`
            );
            setActionError(
              `Published to Blogger, but social sharing failed: ${msg}`
            );
          }
          return;
        }
      }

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

  function syncUrlsInCaptions(nextAngle: SocialPostAngle, nextUtm: boolean) {
    const rawUrl = article.bloggerUrl?.trim();
    if (!rawUrl) return;
    const cat = article.newsCategory ?? article.contentType;
    const slug = article.seo.urlSlug;

    setBlueskyText((prev) => {
      const updated = rewriteBlogUrlInSocialText(
        prev,
        rawUrl,
        buildTrackedArticleUrl(rawUrl, {
          platform: "bluesky",
          angle: nextAngle,
          slug,
          category: cat,
          includeUtm: nextUtm,
        })
      );
      if (Array.from(updated.trim()).length <= 300) {
        return updated;
      }
      return buildFallbackBlueskyText(article, telegramChannelUrl, {
        angle: nextAngle,
        includeUtm: nextUtm,
      });
    });
    setFacebookText((prev) =>
      rewriteBlogUrlInSocialText(
        prev,
        rawUrl,
        buildTrackedArticleUrl(rawUrl, {
          platform: "facebook",
          angle: nextAngle,
          slug,
          category: cat,
          includeUtm: nextUtm,
        })
      )
    );
    setMastodonText((prev) =>
      rewriteBlogUrlInSocialText(
        prev,
        rawUrl,
        buildTrackedArticleUrl(rawUrl, {
          platform: "mastodon",
          angle: nextAngle,
          slug,
          category: cat,
          includeUtm: nextUtm,
        })
      )
    );
    setTelegramText((prev) =>
      rewriteBlogUrlInSocialText(
        prev,
        rawUrl,
        buildTrackedArticleUrl(rawUrl, {
          platform: "telegram",
          angle: nextAngle,
          slug,
          category: cat,
          includeUtm: nextUtm,
        })
      )
    );
  }

  function handleSelectSocialAngle(nextAngle: SocialPostAngle) {
    setSocialAngle(nextAngle);
    syncUrlsInCaptions(nextAngle, includeUtm);
  }

  function handleToggleUtm() {
    const nextUtm = !includeUtm;
    setIncludeUtm(nextUtm);
    syncUrlsInCaptions(socialAngle, nextUtm);
  }

  async function handleRefreshInternalLinksClick() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("refresh-links");
    try {
      const { addedCount } = await onRefreshInternalLinks(article.id);
      setActionSuccess(
        `Added ${addedCount} smart internal link${addedCount === 1 ? "" : "s"} from your live Quant Post blog posts!`
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Failed to scan and insert internal links."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRefreshRichResultsClick() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("refresh-rich-results");
    try {
      const { faqCount, metricsCount } = await onRefreshRichResults(article.id);
      setActionSuccess(
        `Rich Results Pack updated (${faqCount} FAQ item${faqCount === 1 ? "" : "s"}, ${metricsCount} key metric card${metricsCount === 1 ? "" : "s"}, + JSON-LD Schema embedded).`
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Failed to generate Rich Results FAQ & Key Metrics."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateHook(platform: SocialPlatformTab) {
    setActionError("");
    setActionSuccess("");
    setBusyAction("social-draft");
    try {
      const draft = await onGenerateSocialDraft(
        article.id,
        platform,
        socialAngle,
        includeUtm
      );
      if (platform === "bluesky") {
        setBlueskyText(draft);
      } else if (platform === "facebook") {
        setFacebookText(draft);
      } else if (platform === "mastodon") {
        setMastodonText(draft);
      } else {
        setTelegramText(draft);
      }
      const label =
        platform === "facebook"
          ? "Facebook Page"
          : platform === "mastodon"
            ? "Mastodon"
            : platform === "telegram"
              ? "Telegram"
              : "Bluesky";
      const angleLabel =
        SOCIAL_POST_ANGLES.find((a) => a.id === socialAngle)?.label ??
        "Editorial";
      setActionSuccess(
        `Generated ${angleLabel} hook for ${label}${includeUtm ? " with UTM tracking link" : ""}.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to generate social hook."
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

  async function handlePostFacebook() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("facebook-post");
    try {
      await onPostToFacebook(article.id, facebookText);
      setActionSuccess("Published to your Facebook Page with featured image & blog link!");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to publish to Facebook Page."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePostMastodon() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("mastodon-post");
    try {
      await onPostToMastodon(article.id, mastodonText);
      setActionSuccess("Published to Mastodon with your featured image & blog link!");
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to publish to Mastodon."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePostTelegram() {
    setActionError("");
    setActionSuccess("");
    setBusyAction("telegram-post");
    try {
      await onPostToTelegram(article.id, telegramText);
      setActionSuccess(
        `Published to Telegram (${telegramChannelName || "Channel"}) with featured image & article link!`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to publish to Telegram."
      );
    } finally {
      setBusyAction(null);
    }
  }

  const blueskyCharCount = Array.from(blueskyText.trim()).length;
  const facebookCharCount = Array.from(facebookText.trim()).length;
  const mastodonCharCount = Array.from(mastodonText.trim()).length;
  const telegramCharCount = Array.from(telegramText.trim()).length;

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
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {article.imagePrompt && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(article.imagePrompt);
                    setCopiedPrompt(true);
                    setTimeout(() => setCopiedPrompt(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
                >
                  {copiedPrompt ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedPrompt ? "Prompt Copied!" : "Copy Image Prompt"}</span>
                </button>
              )}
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
          </div>
        )}
        {actionError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="flex-1 min-w-[220px]">{actionError}</span>
            {(actionError.toLowerCase().includes("invalid_grant") ||
              actionError.toLowerCase().includes("reconnect blogger") ||
              actionError.toLowerCase().includes("oauth authorization expired")) && (
              <a
                href="/api/auth/google"
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors shrink-0"
              >
                Reconnect Blogger
              </a>
            )}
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

              <div className="md:col-span-2 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 text-[11px]">
                    <Link2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    Smart Internal Links:
                  </span>
                  {article.appliedInternalLinks && article.appliedInternalLinks.length > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {article.appliedInternalLinks.length} live Quant Post{" "}
                      {article.appliedInternalLinks.length === 1 ? "article" : "articles"} linked
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      No internal links inserted yet
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleRefreshInternalLinksClick}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "refresh-links" ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {article.appliedInternalLinks && article.appliedInternalLinks.length > 0
                      ? "Refresh Internal Links"
                      : "Auto-Link Related Posts"}
                  </span>
                </button>
              </div>

              <div className="md:col-span-2 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 text-[11px]">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    Google Rich Results:
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {article.bloggerHtml.includes("application/ld+json")
                      ? "JSON-LD Schema Active"
                      : "JSON-LD Ready on Save"}
                  </span>
                  {article.faqItems && article.faqItems.length > 0 && (
                    <span className="inline-flex items-center rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      {article.faqItems.length} FAQ
                    </span>
                  )}
                  {article.keyMetrics && article.keyMetrics.length > 0 && (
                    <span className="inline-flex items-center rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                      {article.keyMetrics.length} Key Metrics
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleRefreshRichResultsClick}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "refresh-rich-results" ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {article.faqItems && article.faqItems.length > 0
                      ? "Refresh FAQ & Metrics"
                      : "Add FAQ, Metrics & Schema"}
                  </span>
                </button>
              </div>
            </div>

            {/* Editorial & AdSense Quality Audit Panel */}
            {article.qualityReview && (
              <div
                className={`rounded-xl border p-4 space-y-3 text-xs ${
                  article.qualityReview.verdict === "needs_review"
                    ? "border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30"
                    : "border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {article.qualityReview.verdict === "needs_review" ? (
                      <AlertTriangle
                        className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldCheck
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      Editorial &amp; AdSense Quality Review:{" "}
                      <span
                        className={
                          article.qualityReview.verdict === "needs_review"
                            ? "text-amber-700 dark:text-amber-300"
                            : "text-emerald-700 dark:text-emerald-300"
                        }
                      >
                        {article.qualityReview.verdict === "needs_review"
                          ? "NEEDS REVIEW"
                          : "PASSED"}
                      </span>
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    {article.qualityReview.wordCount} words &bull;{" "}
                    {article.qualityReview.sourceLinkCount} verified links
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["Factual", article.qualityReview.factualAccuracy],
                      ["Sources", article.qualityReview.sourceReliability],
                      ["Original", article.qualityReview.originality],
                      ["Category", article.qualityReview.categoryRelevance],
                      ["SEO", article.qualityReview.seoQuality],
                      ["Copyright", article.qualityReview.copyrightRisk],
                      ["Image", article.qualityReview.imageRelevance],
                    ] as Array<[string, QualityCheckStatus]>
                  ).map(([name, st]) => (
                    <span
                      key={name}
                      className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                        st === "pass"
                          ? "border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300"
                          : st === "warning"
                            ? "border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300"
                            : "border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 text-red-700 dark:text-red-300"
                      }`}
                    >
                      <span>{name}</span>
                      <span>
                        {st === "pass" ? "OK" : st === "warning" ? "WARN" : "FAIL"}
                      </span>
                    </span>
                  ))}
                </div>

                {article.qualityReview.flags.length > 0 && (
                  <ul className="space-y-1 list-disc list-inside text-[11px] text-amber-900 dark:text-amber-200">
                    {article.qualityReview.flags.map((flag, idx) => (
                      <li key={idx}>{flag}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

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

            {/* Multi-Platform Social Distribution Card (Bluesky, Facebook Page, Mastodon) */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Promote on Social Media (US &amp; UK Traffic)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Generate an editorial hook and share this article with your featured image &amp; blog link.
                  </p>
                </div>

                {/* Platform Selector Tabs */}
                <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
                  <button
                    type="button"
                    onClick={() => setSocialTab("bluesky")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      socialTab === "bluesky"
                        ? "bg-sky-600 text-white"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <BlueskyButterflyIcon className="h-3.5 w-3.5" />
                    <span>Bluesky</span>
                    {article.blueskyPostUrl && (
                      <CheckCircle2 className="h-3 w-3 opacity-90" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSocialTab("facebook")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      socialTab === "facebook"
                        ? "bg-blue-600 text-white"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Facebook Page</span>
                    {article.facebookPostUrl && (
                      <CheckCircle2 className="h-3 w-3 opacity-90" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSocialTab("mastodon")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      socialTab === "mastodon"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <AtSign className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mastodon</span>
                    {article.mastodonPostUrl && (
                      <CheckCircle2 className="h-3 w-3 opacity-90" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSocialTab("telegram")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      socialTab === "telegram"
                        ? "bg-cyan-600 text-white"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Telegram</span>
                    {article.telegramPostUrl && (
                      <CheckCircle2 className="h-3 w-3 opacity-90" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {!article.bloggerUrl && (
                <p className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  Tip: Publish this article to Blogger first so the live Quant Post
                  article URL (with UTM tracking) is automatically included in your social posts.
                </p>
              )}

              {/* Social Post Angle Customizer & UTM Link Tracking */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Post Angle Customizer
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleUtm}
                    aria-pressed={includeUtm}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      includeUtm
                        ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    <Link2 className="h-3 w-3" aria-hidden="true" />
                    <span>UTM Tracking: {includeUtm ? "ON" : "OFF"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {SOCIAL_POST_ANGLES.map((item) => {
                    const selected = socialAngle === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectSocialAngle(item.id)}
                        title={item.shortHint}
                        className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                          selected
                            ? "border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                            : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        }`}
                      >
                        <div className="text-[11px] font-bold leading-tight">
                          {item.fallbackPrefix} {item.label}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.shortHint}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {includeUtm && (
                  <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    Tracking params:{" "}
                    {new URL(
                      buildTrackedArticleUrl("https://quantpost.app", {
                        platform: socialTab,
                        angle: socialAngle,
                        slug: article.seo.urlSlug,
                        category: article.newsCategory ?? article.contentType,
                        includeUtm: true,
                      })
                    ).search}
                  </p>
                )}
              </div>

              {socialTab === "bluesky" && (
                <div className="space-y-3 rounded-xl border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/15 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {blueskyConnected
                        ? `Posting as @${blueskyHandle}`
                        : "Connect your Bluesky handle in Accounts to publish."}
                    </p>
                    {article.blueskyPostUrl && (
                      <a
                        href={article.blueskyPostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                      >
                        <span>View on Bluesky</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="bluesky-hook-textarea"
                        className="font-semibold text-slate-800 dark:text-slate-200"
                      >
                        Bluesky Caption (Hook + Blog Link)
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
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:border-sky-600 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <ImageIcon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                      <span>
                        {article.featuredImageUrl
                          ? "Featured image will be attached"
                          : "No featured image (text + link only)"}
                      </span>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleGenerateHook("bluesky")}
                        className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction === "social-draft" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                        )}
                        <span>Generate AI Hook</span>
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
              )}

              {socialTab === "facebook" && (
                <div className="space-y-3 rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/15 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {facebookConnected
                        ? `Posting to Facebook Page: ${facebookPageName}`
                        : "Connect your Facebook Page ID & Token in Accounts to publish."}
                    </p>
                    {article.facebookPostUrl && (
                      <a
                        href={article.facebookPostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                      >
                        <span>View on Facebook</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="facebook-hook-textarea"
                        className="font-semibold text-slate-800 dark:text-slate-200"
                      >
                        Facebook Page Post Caption (Hook + Summary + Blog Link)
                      </label>
                      <span
                        className={`font-mono font-semibold ${
                          facebookCharCount > 2500
                            ? "text-red-600 dark:text-red-400"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {facebookCharCount} / 2500
                      </span>
                    </div>
                    <textarea
                      id="facebook-hook-textarea"
                      rows={6}
                      value={facebookText}
                      onChange={(e) => setFacebookText(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <ImageIcon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      <span>
                        {article.featuredImageUrl
                          ? "Featured image will publish to Page photos"
                          : "No featured image (link post will publish)"}
                      </span>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleGenerateHook("facebook")}
                        className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction === "social-draft" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        )}
                        <span>Generate AI Hook</span>
                      </button>

                      {facebookConnected ? (
                        <button
                          type="button"
                          disabled={isBusy || facebookCharCount === 0 || facebookCharCount > 2500}
                          onClick={handlePostFacebook}
                          className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction === "facebook-post" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {article.facebookPostUrl
                              ? "Post Again to Facebook"
                              : "Publish to Facebook Page"}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenAccounts}
                          className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Connect Facebook in Accounts</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {socialTab === "mastodon" && (
                <div className="space-y-3 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/15 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {mastodonConnected
                        ? `Posting as ${mastodonHandle}`
                        : "Connect your Mastodon instance & token in Accounts to publish."}
                    </p>
                    {article.mastodonPostUrl && (
                      <a
                        href={article.mastodonPostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                      >
                        <span>View on Mastodon</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="mastodon-hook-textarea"
                        className="font-semibold text-slate-800 dark:text-slate-200"
                      >
                        Mastodon Post (Hook + Blog Link + Hashtags)
                      </label>
                      <span
                        className={`font-mono font-semibold ${
                          mastodonCharCount > 500
                            ? "text-red-600 dark:text-red-400"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {mastodonCharCount} / 500
                      </span>
                    </div>
                    <textarea
                      id="mastodon-hook-textarea"
                      rows={5}
                      value={mastodonText}
                      onChange={(e) => setMastodonText(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <ImageIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                      <span>
                        {article.featuredImageUrl
                          ? "Featured image will upload as attachment"
                          : "No featured image (text + link only)"}
                      </span>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleGenerateHook("mastodon")}
                        className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction === "social-draft" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                        )}
                        <span>Generate AI Hook</span>
                      </button>

                      {mastodonConnected ? (
                        <button
                          type="button"
                          disabled={isBusy || mastodonCharCount === 0 || mastodonCharCount > 500}
                          onClick={handlePostMastodon}
                          className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction === "mastodon-post" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <AtSign className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {article.mastodonPostUrl
                              ? "Post Again to Mastodon"
                              : "Publish to Mastodon"}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenAccounts}
                          className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                        >
                          <AtSign className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Connect Mastodon in Accounts</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {socialTab === "telegram" && (
                <div className="space-y-3 rounded-xl border border-cyan-200/80 dark:border-cyan-900/60 bg-cyan-50/40 dark:bg-cyan-950/15 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {telegramConnected
                        ? `Posting to Telegram Channel: ${telegramChannelName}`
                        : "Connect your public Telegram Channel in Accounts to publish."}
                    </p>
                    {article.telegramPostUrl && (
                      <a
                        href={article.telegramPostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                      >
                        <span>View on Telegram</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="telegram-hook-textarea"
                        className="font-semibold text-slate-800 dark:text-slate-200"
                      >
                        Telegram Channel Caption (Hook + Summary + Blog Link)
                      </label>
                      <span
                        className={`font-mono font-semibold ${
                          telegramCharCount > 1024
                            ? "text-red-600 dark:text-red-400"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {telegramCharCount} / 1024
                      </span>
                    </div>
                    <textarea
                      id="telegram-hook-textarea"
                      rows={5}
                      value={telegramText}
                      onChange={(e) => setTelegramText(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 leading-relaxed focus:border-cyan-600 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <ImageIcon className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                      <span>
                        {article.featuredImageUrl
                          ? "Featured image + Read Full Article button attached"
                          : "Text post + Read Full Article button"}
                      </span>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleGenerateHook("telegram")}
                        className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction === "social-draft" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                        )}
                        <span>Generate AI Hook</span>
                      </button>

                      {telegramConnected ? (
                        <button
                          type="button"
                          disabled={isBusy || telegramCharCount === 0 || telegramCharCount > 1024}
                          onClick={handlePostTelegram}
                          className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-cyan-700 disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction === "telegram-post" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {article.telegramPostUrl
                              ? "Post Again to Telegram"
                              : "Publish to Telegram"}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenAccounts}
                          className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Connect Telegram in Accounts</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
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

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm inline-flex items-center gap-1.5">
                    <Link2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    <span>Smart Internal Links</span>
                  </h3>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRefreshInternalLinksClick}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 cursor-pointer"
                  >
                    {busyAction === "refresh-links" ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>Auto-Link Related Posts</span>
                  </button>
                </div>

                {article.appliedInternalLinks && article.appliedInternalLinks.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Inserted {article.appliedInternalLinks.length} live Blogger link
                      {article.appliedInternalLinks.length === 1 ? "" : "s"} into article HTML:
                    </p>
                    <ul className="space-y-1.5">
                      {article.appliedInternalLinks.map((link, idx) => (
                        <li key={idx} className="text-slate-700 dark:text-slate-300">
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                          >
                            <span>{link.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">
                    Click &ldquo;Auto-Link Related Posts&rdquo; to scan your live Quant Post blog and insert relevant internal links.
                  </p>
                )}

                {article.seo.internalLinkSuggestions.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Additional Topic Ideas:
                    </p>
                    <ul className="space-y-1">
                      {article.seo.internalLinkSuggestions.map((link, idx) => (
                        <li key={idx} className="text-slate-600 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            &ldquo;{link.anchorText}&rdquo;
                          </span>{" "}
                          &rarr; {link.suggestedTopic}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm inline-flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Google Rich Results Pack (JSON-LD Schema, FAQ &amp; Key Metrics)</span>
                </h3>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleRefreshRichResultsClick}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === "refresh-rich-results" ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {article.faqItems && article.faqItems.length > 0
                      ? "Regenerate FAQ & Metrics"
                      : "Generate FAQ & Metrics"}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Key Metrics / Facts ({article.keyMetrics?.length ?? 0})
                  </p>
                  {article.keyMetrics && article.keyMetrics.length > 0 ? (
                    <ul className="space-y-1">
                      {article.keyMetrics.map((m, i) => (
                        <li key={i} className="text-[11px] text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {m.label}:
                          </span>{" "}
                          {m.value}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      No key metric cards extracted yet.
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    FAQ Schema Items ({article.faqItems?.length ?? 0})
                  </p>
                  {article.faqItems && article.faqItems.length > 0 ? (
                    <ul className="space-y-1">
                      {article.faqItems.map((faq, i) => (
                        <li key={i} className="text-[11px] text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            Q:
                          </span>{" "}
                          {faq.question}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Click &ldquo;Generate FAQ &amp; Metrics&rdquo; to enrich this draft.
                    </p>
                  )}
                </div>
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

        {(blueskyConnected ||
          facebookConnected ||
          mastodonConnected ||
          telegramConnected) && (
          <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Also Share to Connected Accounts
              </p>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                With image, hook &amp; blog URL
              </span>
            </div>

            <div className="space-y-1.5">
              {blueskyConnected && (
                <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={sharePlatforms.bluesky}
                      onChange={(e) =>
                        setSharePlatforms((prev) => ({
                          ...prev,
                          bluesky: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Bluesky
                    </span>
                    {blueskyHandle && (
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        (@{blueskyHandle})
                      </span>
                    )}
                  </span>
                  {article.blueskyPostUrl && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Already posted
                    </span>
                  )}
                </label>
              )}

              {facebookConnected && (
                <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={sharePlatforms.facebook}
                      onChange={(e) =>
                        setSharePlatforms((prev) => ({
                          ...prev,
                          facebook: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Facebook Page
                    </span>
                    {facebookPageName && (
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        ({facebookPageName})
                      </span>
                    )}
                  </span>
                  {article.facebookPostUrl && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Already posted
                    </span>
                  )}
                </label>
              )}

              {mastodonConnected && (
                <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={sharePlatforms.mastodon}
                      onChange={(e) =>
                        setSharePlatforms((prev) => ({
                          ...prev,
                          mastodon: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Mastodon
                    </span>
                    {mastodonHandle && (
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        ({mastodonHandle})
                      </span>
                    )}
                  </span>
                  {article.mastodonPostUrl && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Already posted
                    </span>
                  )}
                </label>
              )}

              {telegramConnected && (
                <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={sharePlatforms.telegram}
                      onChange={(e) =>
                        setSharePlatforms((prev) => ({
                          ...prev,
                          telegram: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      Telegram
                    </span>
                    {telegramChannelName && (
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        ({telegramChannelName})
                      </span>
                    )}
                  </span>
                  {article.telegramPostUrl && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Already posted
                    </span>
                  )}
                </label>
              )}
            </div>
          </div>
        )}

        {(article.status === "needs_review" ||
          article.qualityReview?.verdict === "needs_review") && (
          <div className="mt-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs space-y-2">
            <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Human Review Required Before Live Publish</span>
            </p>
            {article.qualityReview?.flags && article.qualityReview.flags.length > 0 && (
              <ul className="list-disc list-inside text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5">
                {article.qualityReview.flags.slice(0, 3).map((flag, idx) => (
                  <li key={idx}>{flag}</li>
                ))}
              </ul>
            )}
            <label className="flex items-start gap-2 pt-1 cursor-pointer text-slate-800 dark:text-slate-100">
              <input
                type="checkbox"
                checked={confirmHumanReview}
                onChange={(e) => setConfirmHumanReview(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
              />
              <span className="font-semibold">
                I have reviewed and verified all flagged items above.
              </span>
            </label>
          </div>
        )}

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
            disabled={
              (article.status === "needs_review" ||
                article.qualityReview?.verdict === "needs_review") &&
              !confirmHumanReview
            }
            onClick={() => handlePublishAction("publish")}
            className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
    needs_review: "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700",
    draft: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
    blogger_draft: "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800",
    published: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    failed: "bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
  };
  const labels: Record<ArticleRecord["status"], string> = {
    ready: "Ready for Approval",
    needs_review: "NEEDS REVIEW",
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
