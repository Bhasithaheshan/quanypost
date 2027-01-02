"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GENERATION_STAGES,
  type ApiKeysConfigPublic,
  type ArticleContentType,
  type ArticleRecord,
  type BlueskyAccountPublic,
  type FacebookPagePublic,
  type GenerationStageId,
  type MastodonAccountPublic,
  type NewsCategory,
  type SocialPostAngle,
  type StreamProgressEvent,
  type StudioView,
  type SystemStatus,
  type TelegramChannelPublic,
} from "@/lib/types";
import { AccountsPanel } from "./AccountsPanel";
import { ApiKeysPanel } from "./ApiKeysPanel";
import { AINewsGeneratorPanel } from "./AINewsGeneratorPanel";
import { type DuplicateMatch } from "./ArticleGeneratorForm";
import { ArticleHistory } from "./ArticleHistory";
import { ArticlePreviewPanel } from "./ArticlePreviewPanel";
import { GenerationProgress } from "./GenerationProgress";
import { HeaderBar } from "./HeaderBar";
import { SetupGuideModal } from "./SetupGuideModal";
import { SideNavBar } from "./SideNavBar";

interface DashboardClientProps {
  initialStatus: SystemStatus;
  initialArticles: ArticleRecord[];
  initialBlueskyAccount: BlueskyAccountPublic | null;
  initialMastodonAccount: MastodonAccountPublic | null;
  initialFacebookPage: FacebookPagePublic | null;
  initialTelegramChannel: TelegramChannelPublic | null;
  initialApiConfig: ApiKeysConfigPublic;
}

type GenerateRequest = {
  mode: "news-hub";
  payload: {
    newsCategory: NewsCategory;
    newsSubcategory: string;
    headline: string;
    sourceUrl: string;
    sourceName?: string;
    sourceSummary?: string;
    newsDate: string;
    youtubeUrl: string;
    additionalInstructions: string;
    allowDuplicate: boolean;
  };
};

export function DashboardClient({
  initialStatus,
  initialArticles,
  initialBlueskyAccount,
  initialMastodonAccount,
  initialFacebookPage,
  initialTelegramChannel,
  initialApiConfig,
}: DashboardClientProps) {
  const router = useRouter();

  const [status, setStatus] = useState<SystemStatus>(initialStatus);
  const [blueskyAccount, setBlueskyAccount] =
    useState<BlueskyAccountPublic | null>(initialBlueskyAccount);
  const [mastodonAccount, setMastodonAccount] =
    useState<MastodonAccountPublic | null>(initialMastodonAccount);
  const [facebookPage, setFacebookPage] =
    useState<FacebookPagePublic | null>(initialFacebookPage);
  const [telegramChannel, setTelegramChannel] =
    useState<TelegramChannelPublic | null>(initialTelegramChannel);
  const [apiConfig, setApiConfig] =
    useState<ApiKeysConfigPublic>(initialApiConfig);
  const [articles, setArticles] = useState<ArticleRecord[]>(initialArticles);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(
    initialArticles[0]?.id ?? null
  );
  const [studioMode, setStudioMode] = useState<StudioView>("news-hub");
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<
    "all" | ArticleContentType
  >("all");
  const [setupOpen, setSetupOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const leftPanelScrollRef = useRef<HTMLDivElement | null>(null);
  const rightPanelScrollRef = useRef<HTMLDivElement | null>(null);

  // Generation pipeline state
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeStage, setActiveStage] = useState<GenerationStageId | null>(null);
  const [completedStages, setCompletedStages] = useState<GenerationStageId[]>([]);
  const [progressMessage, setProgressMessage] = useState("");
  const [generationWarning, setGenerationWarning] = useState("");
  const [generationError, setGenerationError] = useState("");
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [lastGenerateRequest, setLastGenerateRequest] =
    useState<GenerateRequest | null>(null);

  const selectedArticle =
    articles.find((item) => item.id === selectedArticleId) ?? null;

  function upsertArticle(record: ArticleRecord) {
    const exists = articles.some((item) => item.id === record.id);
    if (exists) {
      // Keep left-panel pipeline alerts aligned with the updated article's quality/image state.
      if (record.qualityReview?.verdict === "pass" && Boolean(record.featuredImageUrl)) {
        setGenerationWarning((prevWarn) =>
          prevWarn && /NEEDS REVIEW|missing|Featured Image|Cloudinary/i.test(prevWarn)
            ? ""
            : prevWarn
        );
        setProgressMessage((prevMsg) => {
          if (record.status === "published") {
            return "Article published live to Quant Post.";
          }
          if (prevMsg && /NEEDS REVIEW|Add or generate an image/i.test(prevMsg)) {
            return "Article ready for your review and approval.";
          }
          return prevMsg;
        });
      } else if (
        record.qualityReview?.verdict === "needs_review" &&
        Boolean(record.featuredImageUrl)
      ) {
        setGenerationWarning((prevWarn) =>
          prevWarn && /Featured Image|Cloudinary/i.test(prevWarn)
            ? `Quality Audit flagged NEEDS REVIEW: ${record.qualityReview?.flags[0] ?? "Please review flagged checks before publishing."}`
            : prevWarn
        );
      }
    }

    setArticles((prev) => {
      if (prev.some((item) => item.id === record.id)) {
        return prev.map((item) => (item.id === record.id ? record : item));
      }
      return [record, ...prev];
    });
    setSelectedArticleId(record.id);
  }

  async function runGenerationStream(req: GenerateRequest) {
    setLastGenerateRequest(req);
    setDuplicates([]);
    setGenerationError("");
    setGenerationWarning("");
    setProgressMessage(
      req.payload.newsCategory === "financial-news"
        ? "Starting Financial News research & writing pipeline..."
        : req.payload.newsCategory === "usa-uk-news"
          ? "Starting USA / UK News research & writing pipeline..."
          : "Starting AI News research & writing pipeline..."
    );
    setActiveStage("researching");
    setCompletedStages([]);
    setIsGenerating(true);
    scrollLeftPanelToTop();

    const endpoint = "/api/news/generate";

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 110_000);

    let receivedTerminalEvent = false;

    const processEventLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line) return;

      let event: StreamProgressEvent;
      try {
        event = JSON.parse(line) as StreamProgressEvent;
      } catch {
        throw new Error(
          "Server returned an unexpected response while generating. Please click Retry Generation."
        );
      }

      if (event.type === "progress" && event.stage) {
        const stageIdx = GENERATION_STAGES.findIndex(
          (s) => s.id === event.stage
        );
        setActiveStage(event.stage);
        setCompletedStages(
          GENERATION_STAGES.slice(0, Math.max(0, stageIdx)).map((s) => s.id)
        );
        if (event.message) {
          setProgressMessage(event.message);
        }
      } else if (event.type === "complete" && event.article) {
        receivedTerminalEvent = true;
        setCompletedStages(GENERATION_STAGES.map((s) => s.id));
        setActiveStage("ready");
        setGenerationWarning(event.warning ?? "");
        setProgressMessage(
          event.message ?? "Article ready for your review and approval."
        );
        upsertArticle(event.article);
      } else if (event.type === "error") {
        receivedTerminalEvent = true;
        throw new Error(
          event.error ?? "Article generation encountered an error."
        );
      }
    };

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.payload),
        signal: controller.signal,
      });

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      if (res.status === 409) {
        const dupData = (await res.json()) as {
          duplicates?: DuplicateMatch[];
          error?: string;
        };
        setDuplicates(dupData.duplicates ?? []);
        setActiveStage(null);
        setProgressMessage("");
        setIsGenerating(false);
        return;
      }

      if (!res.ok || !res.body) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(
          errData.error ?? `Generation request failed (${res.status}).`
        );
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          processEventLine(rawLine);
        }
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        processEventLine(buffer);
      }

      if (!receivedTerminalEvent) {
        throw new Error(
          "Generation stream ended before completion (likely a server timeout). Please click Retry Generation."
        );
      }
    } catch (err) {
      const isAbort =
        err instanceof DOMException && err.name === "AbortError";
      setGenerationError(
        isAbort
          ? "Generation timed out waiting for the server. Please click Retry Generation."
          : err instanceof Error
            ? err.message
            : "Unexpected error during article generation."
      );
      setProgressMessage("");
    } finally {
      clearTimeout(timeoutId);
      setIsGenerating(false);
    }
  }

  async function handleGenerateNews(payload: {
    newsCategory: NewsCategory;
    newsSubcategory: string;
    headline: string;
    sourceUrl: string;
    sourceName?: string;
    sourceSummary?: string;
    newsDate: string;
    youtubeUrl: string;
    additionalInstructions: string;
    allowDuplicate: boolean;
  }) {
    await runGenerationStream({ mode: "news-hub", payload });
  }

  async function handleUpdateArticle(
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
  ) {
    const res = await fetch(`/api/articles/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to update article.");
    }
    upsertArticle(data.article);
  }

  async function handleRegenerateArticle(id: string, instructions?: string) {
    const res = await fetch(`/api/articles/${id}/regenerate-article`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        additionalInstructions: instructions,
      }),
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to regenerate article.");
    }
    upsertArticle(data.article);
  }

  async function handleRegenerateImage(id: string, customPrompt?: string) {
    const res = await fetch(`/api/articles/${id}/regenerate-image`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customPrompt }),
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to regenerate featured image.");
    }
    upsertArticle(data.article);
  }

  async function handleUploadImage(id: string, file: File) {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`/api/articles/${id}/upload-image`, {
      method: "POST",
      body: formData,
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to upload image to Cloudinary.");
    }
    upsertArticle(data.article);
  }

  async function handlePublishToBlogger(
    id: string,
    mode: "publish" | "draft",
    confirmHumanReview = false
  ) {
    const res = await fetch(`/api/articles/${id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, confirmHumanReview }),
    });
    const data = (await res.json()) as {
      article?: ArticleRecord;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.article) {
      if (data.article) {
        upsertArticle(data.article);
      }
      if (data.code === "BLOGGER_INVALID_GRANT" || res.status === 401) {
        setStatus((prev) => ({
          ...prev,
          bloggerConnected: false,
          bloggerConnectionError: data.error,
        }));
      }
      throw new Error(data.error ?? "Failed to publish to Blogger.");
    }
    upsertArticle(data.article);
  }

  async function handleGenerateBlueskyDraft(id: string) {
    const res = await fetch(`/api/articles/${id}/bluesky-draft`, {
      method: "POST",
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to generate Bluesky hook.");
    }
    upsertArticle(data.article);
  }

  async function handlePostToBluesky(id: string, text: string) {
    const res = await fetch(`/api/articles/${id}/post-bluesky`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to post to Bluesky.");
    }
    upsertArticle(data.article);
  }

  async function handleGenerateSocialDraft(
    id: string,
    platform: "bluesky" | "mastodon" | "facebook" | "telegram",
    angle?: SocialPostAngle,
    includeUtm = true
  ): Promise<string> {
    const res = await fetch(`/api/articles/${id}/social-draft`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform, angle, includeUtm }),
    });
    const data = (await res.json()) as { text?: string; error?: string };
    if (!res.ok || !data.text) {
      throw new Error(data.error ?? `Failed to generate ${platform} hook.`);
    }
    return data.text;
  }

  async function handleRefreshInternalLinks(id: string): Promise<{
    addedCount: number;
  }> {
    const res = await fetch(`/api/articles/${id}/internal-links`, {
      method: "POST",
    });
    const data = (await res.json()) as {
      article?: ArticleRecord;
      addedCount?: number;
      error?: string;
    };
    if (!res.ok || !data.article) {
      throw new Error(
        data.error ?? "Failed to scan and insert internal links."
      );
    }
    upsertArticle(data.article);
    return { addedCount: data.addedCount ?? 0 };
  }

  async function handleRefreshRichResults(id: string): Promise<{
    faqCount: number;
    metricsCount: number;
  }> {
    const res = await fetch(`/api/articles/${id}/rich-results`, {
      method: "POST",
    });
    const data = (await res.json()) as {
      article?: ArticleRecord;
      faqCount?: number;
      metricsCount?: number;
      error?: string;
    };
    if (!res.ok || !data.article) {
      throw new Error(
        data.error ?? "Failed to generate Rich Results FAQ & Key Metrics."
      );
    }
    upsertArticle(data.article);
    return {
      faqCount: data.faqCount ?? 0,
      metricsCount: data.metricsCount ?? 0,
    };
  }

  async function handlePostToMastodon(id: string, text: string) {
    const res = await fetch(`/api/articles/${id}/post-mastodon`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to post to Mastodon.");
    }
    upsertArticle(data.article);
  }

  async function handlePostToFacebook(id: string, text: string) {
    const res = await fetch(`/api/articles/${id}/post-facebook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to publish to Facebook Page.");
    }
    upsertArticle(data.article);
  }

  async function handlePostToTelegram(id: string, text?: string) {
    const res = await fetch(`/api/articles/${id}/post-telegram`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(text ? { text } : {}),
    });
    const data = (await res.json()) as { article?: ArticleRecord; error?: string };
    if (!res.ok || !data.article) {
      throw new Error(data.error ?? "Failed to publish to Telegram channel.");
    }
    upsertArticle(data.article);
  }

  async function handleBroadcastSocial(
    id: string,
    platforms: Array<"bluesky" | "facebook" | "mastodon" | "telegram">,
    options?: {
      angle?: SocialPostAngle;
      includeUtm?: boolean;
      texts?: Partial<
        Record<"bluesky" | "facebook" | "mastodon" | "telegram", string>
      >;
    }
  ): Promise<
    Array<{
      platform: "bluesky" | "facebook" | "mastodon" | "telegram";
      ok: boolean;
      postUrl?: string;
      error?: string;
    }>
  > {
    const res = await fetch(`/api/articles/${id}/broadcast-social`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platforms,
        angle: options?.angle,
        includeUtm: options?.includeUtm ?? true,
        texts: options?.texts,
      }),
    });
    const data = (await res.json()) as {
      article?: ArticleRecord;
      results?: Array<{
        platform: "bluesky" | "facebook" | "mastodon" | "telegram";
        ok: boolean;
        postUrl?: string;
        error?: string;
      }>;
      error?: string;
    };
    if (!res.ok || !data.results) {
      throw new Error(data.error ?? "Failed to share article to social accounts.");
    }
    if (data.article) {
      upsertArticle(data.article);
    }
    return data.results;
  }

  async function handleDeleteArticle(id: string) {
    const res = await fetch(`/api/articles/${id}`, { method: "DELETE" });
    if (!res.ok) return;
    setArticles((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      if (selectedArticleId === id) {
        setSelectedArticleId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function handleBlueskyAccountChanged(account: BlueskyAccountPublic | null) {
    setBlueskyAccount(account);
    setStatus((prev) => ({
      ...prev,
      blueskyConnected: Boolean(account),
      blueskyHandle: account?.handle,
    }));
  }

  function handleMastodonAccountChanged(account: MastodonAccountPublic | null) {
    setMastodonAccount(account);
    setStatus((prev) => ({
      ...prev,
      mastodonConnected: Boolean(account),
      mastodonHandle: account ? `@${account.username}` : undefined,
    }));
  }

  function handleFacebookPageChanged(page: FacebookPagePublic | null) {
    setFacebookPage(page);
    setStatus((prev) => ({
      ...prev,
      facebookConnected: Boolean(page),
      facebookPageName: page?.pageName,
    }));
  }

  function handleTelegramChannelChanged(channel: TelegramChannelPublic | null) {
    setTelegramChannel(channel);
    setStatus((prev) => ({
      ...prev,
      telegramConnected: Boolean(channel),
      telegramChannelName: channel
        ? channel.channelUsername
          ? `@${channel.channelUsername}`
          : channel.channelTitle
        : undefined,
    }));
  }

  function handleApiConfigChanged(nextConfig: ApiKeysConfigPublic) {
    setApiConfig(nextConfig);
    setStatus((prev) => ({
      ...prev,
      geminiConfigured: nextConfig.totalGeminiKeys > 0,
      geminiKeyCount: nextConfig.totalGeminiKeys,
      cloudflareConfigured: nextConfig.totalCloudflareAccounts > 0,
      cloudflareAccountCount: nextConfig.totalCloudflareAccounts,
    }));
  }

  function scrollLeftPanelToTop() {
    leftPanelScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function scrollRightPanelToTop() {
    rightPanelScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function scrollToWorkspaceTop() {
    leftPanelScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    rightPanelScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const newsArticles = articles.filter((a) => a.contentType !== "ai-tools");
  const coveredHeadlines = newsArticles.map((a) => a.toolName);

  return (
    <div className="min-h-dvh lg:h-dvh lg:overflow-hidden bg-slate-50/50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row transition-colors">
      {/* Left Fixed & Independently Scrollable Sidebar */}
      <SideNavBar
        activeMode={studioMode}
        onSelectMode={(mode) => {
          setStudioMode(mode);
          setDuplicates([]);
          scrollToWorkspaceTop();
        }}
        onOpenSetupGuide={() => setSetupOpen(true)}
        bloggerBlogUrl={status.bloggerBlogUrl}
        authConfigured={status.authConfigured}
        onLogout={handleLogout}
      />

      {/* Right Shell: Fixed Horizontal Top Navbar + Independent Scrolling Workspace */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col lg:h-dvh lg:overflow-hidden">
        <HeaderBar
          status={status}
          onOpenSetupGuide={() => setSetupOpen(true)}
        />

        <main
          ref={mainScrollRef}
          className={
            studioMode === "accounts" || studioMode === "apis"
              ? "flex-1 min-h-0 lg:overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 panel-scroll"
              : "flex-1 min-h-0 lg:overflow-y-auto xl:overflow-hidden px-4 sm:px-6 lg:px-8 pt-6 pb-8 xl:py-0 xl:flex xl:flex-col panel-scroll"
          }
        >
          {studioMode === "accounts" ? (
            <div className="mx-auto w-full max-w-[1440px] space-y-8">
              <AccountsPanel
                account={blueskyAccount}
                onConnected={handleBlueskyAccountChanged}
                onDisconnected={() => handleBlueskyAccountChanged(null)}
                mastodonAccount={mastodonAccount}
                onMastodonConnected={handleMastodonAccountChanged}
                onMastodonDisconnected={() => handleMastodonAccountChanged(null)}
                facebookPage={facebookPage}
                onFacebookConnected={handleFacebookPageChanged}
                onFacebookDisconnected={() => handleFacebookPageChanged(null)}
                telegramChannel={telegramChannel}
                onTelegramConnected={handleTelegramChannelChanged}
                onTelegramDisconnected={() => handleTelegramChannelChanged(null)}
              />
            </div>
          ) : studioMode === "apis" ? (
            <div className="mx-auto w-full max-w-[1440px] space-y-8">
              <ApiKeysPanel
                apiConfig={apiConfig}
                onConfigChanged={handleApiConfigChanged}
              />
            </div>
          ) : (
            <div className="mx-auto w-full max-w-[1440px] xl:flex-1 xl:min-h-0 xl:overflow-hidden">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8 xl:h-full xl:min-h-0 items-start xl:items-stretch">
                {/* Left Independently Scrollable Panel: Discovery, Generation Form & Pipeline Progress */}
                <div
                  ref={leftPanelScrollRef}
                  className="xl:col-span-5 min-w-0 min-h-0 xl:h-full xl:overflow-y-auto xl:pt-6 xl:pb-10 xl:pr-2 space-y-6 panel-scroll"
                >
                  <GenerationProgress
                    activeStage={activeStage}
                    completedStages={completedStages}
                    statusMessage={progressMessage}
                    warningMessage={generationWarning}
                    errorMessage={generationError}
                    isGenerating={isGenerating}
                    onRetry={
                      lastGenerateRequest
                        ? () => runGenerationStream(lastGenerateRequest)
                        : undefined
                    }
                  />

                  <AINewsGeneratorPanel
                    isGenerating={isGenerating}
                    duplicates={duplicates}
                    coveredHeadlines={coveredHeadlines}
                    onGenerateNews={handleGenerateNews}
                    onSelectExisting={(id) => {
                      setSelectedArticleId(id);
                      setDuplicates([]);
                      scrollRightPanelToTop();
                    }}
                    onDismissDuplicates={() => setDuplicates([])}
                  />
                </div>

                {/* Right Independently Scrollable Panel: Full Article Preview, SEO, Publishing & History */}
                <div
                  ref={rightPanelScrollRef}
                  className="xl:col-span-7 min-w-0 min-h-0 xl:h-full xl:overflow-y-auto xl:pt-6 xl:pb-10 xl:pr-2 space-y-8 panel-scroll"
                >
                  <ArticlePreviewPanel
                    article={selectedArticle}
                    bloggerConnected={status.bloggerConnected}
                    bloggerBlogName={status.bloggerBlogName}
                    blueskyConnected={Boolean(blueskyAccount)}
                    blueskyHandle={blueskyAccount?.handle}
                    mastodonConnected={Boolean(mastodonAccount)}
                    mastodonHandle={
                      mastodonAccount ? `@${mastodonAccount.username}` : undefined
                    }
                    facebookConnected={Boolean(facebookPage)}
                    facebookPageName={facebookPage?.pageName}
                    telegramConnected={Boolean(telegramChannel)}
                    telegramChannelName={
                      telegramChannel
                        ? telegramChannel.channelUsername
                          ? `@${telegramChannel.channelUsername}`
                          : telegramChannel.channelTitle
                        : undefined
                    }
                    telegramChannelUrl={telegramChannel?.channelUrl}
                    onOpenAccounts={() => {
                      setStudioMode("accounts");
                      scrollToWorkspaceTop();
                    }}
                    onUpdateArticle={handleUpdateArticle}
                    onRegenerateArticle={handleRegenerateArticle}
                    onRegenerateImage={handleRegenerateImage}
                    onUploadImage={handleUploadImage}
                    onPublishToBlogger={handlePublishToBlogger}
                    onGenerateBlueskyDraft={handleGenerateBlueskyDraft}
                    onPostToBluesky={handlePostToBluesky}
                    onGenerateSocialDraft={handleGenerateSocialDraft}
                    onRefreshInternalLinks={handleRefreshInternalLinks}
                    onRefreshRichResults={handleRefreshRichResults}
                    onPostToMastodon={handlePostToMastodon}
                    onPostToFacebook={handlePostToFacebook}
                    onPostToTelegram={handlePostToTelegram}
                    onBroadcastSocial={handleBroadcastSocial}
                  />

                  {/* Article History */}
                  <div id="article-history-section">
                    <ArticleHistory
                      articles={articles}
                      selectedId={selectedArticleId}
                      categoryFilter={historyCategoryFilter}
                      onCategoryFilterChange={setHistoryCategoryFilter}
                      onSelect={(item) => {
                        setSelectedArticleId(item.id);
                        scrollRightPanelToTop();
                      }}
                      onDelete={handleDeleteArticle}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      <SetupGuideModal
        open={setupOpen}
        status={status}
        onClose={() => setSetupOpen(false)}
      />
    </div>
  );
}
