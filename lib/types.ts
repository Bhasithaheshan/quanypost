export type NewsCategory = "ai-news" | "financial-news" | "usa-uk-news";
export type FinancialSubcategory =
  | "all"
  | "stock-market"
  | "cryptocurrency"
  | "forex";
export type RegionSubcategory = "both" | "usa" | "uk";

export type ArticleContentType =
  | "ai-tools"
  | "ai-news"
  | "financial-news"
  | "usa-uk-news";
export type StudioView = "news-hub" | "accounts" | "apis";

export const MAX_DASHBOARD_API_KEYS = 10;

export type GenerationStageId =
  | "researching"
  | "writing"
  | "seo"
  | "generating_image"
  | "uploading_image"
  | "preparing_html"
  | "ready";

export interface GenerationStageInfo {
  id: GenerationStageId;
  stepNumber: number;
  label: string;
  description: string;
}

export const GENERATION_STAGES: GenerationStageInfo[] = [
  {
    id: "researching",
    stepNumber: 1,
    label: "Researching Topic",
    description: "Gathering verified facts, latest details, and official sources.",
  },
  {
    id: "writing",
    stepNumber: 2,
    label: "Writing Blog Article",
    description: "Drafting an engaging, original news editorial for US & UK readers.",
  },
  {
    id: "seo",
    stepNumber: 3,
    label: "Generating SEO Metadata",
    description: "Creating title, meta description, URL slug, keywords, and Blogger labels.",
  },
  {
    id: "generating_image",
    stepNumber: 4,
    label: "Creating Featured Image",
    description:
      "Generating a bespoke 16:9 editorial tech visual with Workers AI / Gemini.",
  },
  {
    id: "uploading_image",
    stepNumber: 5,
    label: "Uploading to Cloudinary",
    description: "Hosting the featured image on Cloudinary for a permanent HTTPS URL.",
  },
  {
    id: "preparing_html",
    stepNumber: 6,
    label: "Preparing Blogger HTML",
    description: "Formatting responsive Blogger markup and media embeds.",
  },
  {
    id: "ready",
    stepNumber: 7,
    label: "Ready to Publish",
    description: "Article draft saved and ready for your review and explicit approval.",
  },
];

export type ArticleStatus =
  | "draft"
  | "needs_review"
  | "ready"
  | "blogger_draft"
  | "published"
  | "failed";

export type QualityCheckStatus = "pass" | "warning" | "fail";

export interface QualityReviewReport {
  verdict: "pass" | "needs_review";
  factualAccuracy: QualityCheckStatus;
  sourceReliability: QualityCheckStatus;
  originality: QualityCheckStatus;
  categoryRelevance: QualityCheckStatus;
  seoQuality: QualityCheckStatus;
  copyrightRisk: QualityCheckStatus;
  imageRelevance: QualityCheckStatus;
  wordCount: number;
  sourceLinkCount: number;
  flags: string[];
  reviewedAt: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export type SocialPlatform = "bluesky" | "mastodon" | "facebook" | "telegram";

export type SocialPostAngle =
  | "breaking-alert"
  | "key-takeaways"
  | "investor-impact"
  | "discussion-hook";

export interface AppliedInternalLink {
  title: string;
  url: string;
  labels?: string[];
}

export interface ArticleFaqItem {
  question: string;
  answer: string;
}

export interface FinancialKeyMetric {
  label: string;
  value: string;
  note?: string;
}

export interface InternalLinkSuggestion {
  anchorText: string;
  suggestedTopic: string;
  suggestedSlug: string;
}

export interface ArticleSEO {
  seoTitle: string;
  metaDescription: string;
  urlSlug: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  labels: string[];
  imageAltText: string;
  internalLinkSuggestions: InternalLinkSuggestion[];
}

export interface ArticleRecord {
  id: string;
  contentType?: ArticleContentType;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  toolName: string;
  sourceUrl?: string;
  newsDate?: string;
  youtubeUrl: string;
  youtubeVideoId: string;
  additionalInstructions: string;
  seo: ArticleSEO;
  imagePrompt: string;
  featuredImageUrl: string;
  cloudinaryPublicId: string;
  /** Structured article HTML body */
  bodyHtml: string;
  /** Complete responsive Blogger-ready HTML including featured image & optional YouTube video */
  bloggerHtml: string;
  sources: GroundingSource[];
  appliedInternalLinks?: AppliedInternalLink[];
  faqItems?: ArticleFaqItem[];
  keyMetrics?: FinancialKeyMetric[];
  researchSummary: string;
  status: ArticleStatus;
  bloggerPostId?: string;
  bloggerUrl?: string;
  blueskyPostText?: string;
  blueskyPostUri?: string;
  blueskyPostUrl?: string;
  blueskyPostedAt?: string;
  mastodonPostText?: string;
  mastodonPostId?: string;
  mastodonPostUrl?: string;
  mastodonPostedAt?: string;
  facebookPostText?: string;
  facebookPostId?: string;
  facebookPostUrl?: string;
  facebookPostedAt?: string;
  telegramPostText?: string;
  telegramMessageId?: string;
  telegramPostUrl?: string;
  telegramPostedAt?: string;
  qualityReview?: QualityReviewReport;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
}

export interface BlueskyAccountPublic {
  handle: string;
  did: string;
  displayName?: string;
  pdsUrl: string;
  connectedAt: string;
}

export interface BlueskyAccountStored extends BlueskyAccountPublic {
  appPasswordEncrypted: string;
}

export interface MastodonAccountPublic {
  instanceUrl: string;
  accountId: string;
  username: string;
  acct: string;
  displayName?: string;
  profileUrl: string;
  connectedAt: string;
}

export interface MastodonAccountStored extends MastodonAccountPublic {
  accessTokenEncrypted: string;
}

export interface FacebookPagePublic {
  pageId: string;
  pageName: string;
  username?: string;
  pageUrl?: string;
  connectedAt: string;
}

export interface FacebookPageStored extends FacebookPagePublic {
  pageAccessTokenEncrypted: string;
}

export interface TelegramChannelPublic {
  chatId: string;
  channelTitle: string;
  channelUsername?: string;
  channelUrl?: string;
  botUsername?: string;
  connectedAt: string;
}

export interface TelegramChannelStored extends TelegramChannelPublic {
  botTokenEncrypted: string;
}

export interface GeminiApiKeyPublic {
  id: string;
  label: string;
  maskedKey: string;
  addedAt: string;
}

export interface GeminiApiKeyStored extends GeminiApiKeyPublic {
  encryptedKey: string;
}

export interface CloudflareCredentialPublic {
  id: string;
  label: string;
  accountId: string;
  maskedToken: string;
  model?: string;
  addedAt: string;
}

export interface CloudflareCredentialStored extends CloudflareCredentialPublic {
  encryptedToken: string;
}

export interface ApiKeysConfigPublic {
  maxPerProvider: number;
  geminiKeys: GeminiApiKeyPublic[];
  envGeminiKeyCount: number;
  totalGeminiKeys: number;
  cloudflareAccounts: CloudflareCredentialPublic[];
  envCloudflareCount: number;
  totalCloudflareAccounts: number;
}

export interface NewsDiscoveryItem {
  id: string;
  headline: string;
  sourceName: string;
  url: string;
  publishedAt: string;
  summary: string;
  categoryHint?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
}

export interface StreamProgressEvent {
  type: "progress" | "complete" | "error";
  stage?: GenerationStageId;
  message?: string;
  warning?: string;
  article?: ArticleRecord;
  error?: string;
  code?: string;
  duplicates?: Array<{
    id: string;
    toolName: string;
    title: string;
    status: ArticleStatus;
    bloggerUrl?: string;
    createdAt: string;
  }>;
}

export interface SystemStatus {
  authenticated: boolean;
  authConfigured: boolean;
  geminiConfigured: boolean;
  geminiKeyCount: number;
  cloudflareConfigured: boolean;
  cloudflareAccountCount: number;
  cloudinaryConfigured: boolean;
  bloggerConfigured: boolean;
  bloggerConnected: boolean;
  bloggerBlogName?: string;
  bloggerBlogUrl?: string;
  bloggerConnectionError?: string;
  blueskyConnected: boolean;
  blueskyHandle?: string;
  mastodonConnected: boolean;
  mastodonHandle?: string;
  facebookConnected: boolean;
  facebookPageName?: string;
  telegramConnected: boolean;
  telegramChannelName?: string;
  storageBackend: "upstash-redis" | "local-file" | "ephemeral-tmp";
  storageWarning?: string;
}
