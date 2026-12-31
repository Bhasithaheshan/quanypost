import { promises as fs } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import type {
  ArticleRecord,
  BlueskyAccountStored,
  CloudflareCredentialStored,
  FacebookPageStored,
  GeminiApiKeyStored,
  MastodonAccountStored,
  TelegramChannelStored,
} from "./types";

const ARTICLES_KEY = "ai_beyond:ai_tools:articles";
const OAUTH_TOKEN_KEY = "ai_beyond:ai_tools:google_refresh_token";
const BLUESKY_ACCOUNT_KEY = "ai_beyond:ai_tools:bluesky_account";
const MASTODON_ACCOUNT_KEY = "ai_beyond:ai_tools:mastodon_account";
const FACEBOOK_PAGE_KEY = "ai_beyond:ai_tools:facebook_page";
const TELEGRAM_CHANNEL_KEY = "ai_beyond:ai_tools:telegram_channel";
const GEMINI_KEYS_STORAGE_KEY = "ai_beyond:ai_tools:gemini_api_keys";
const CLOUDFLARE_ACCOUNTS_STORAGE_KEY = "ai_beyond:ai_tools:cloudflare_ai_accounts";

interface LocalStoreData {
  articles: ArticleRecord[];
  googleRefreshToken?: string;
  blueskyAccount?: BlueskyAccountStored;
  mastodonAccount?: MastodonAccountStored;
  facebookPage?: FacebookPageStored;
  telegramChannel?: TelegramChannelStored;
  geminiApiKeys?: GeminiApiKeyStored[];
  cloudflareAccounts?: CloudflareCredentialStored[];
}

export type StorageBackendType = "upstash-redis" | "local-file" | "ephemeral-tmp";

export function getStorageInfo(): {
  backend: StorageBackendType;
  warning?: string;
} {
  if (
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  ) {
    return { backend: "upstash-redis" };
  }
  if (process.env.VERCEL) {
    return {
      backend: "ephemeral-tmp",
      warning:
        "Running on Vercel without Upstash Redis configured. Article history uses temporary /tmp storage — connect UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN for permanent history.",
    };
  }
  return { backend: "local-file" };
}

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function getLocalFilePath(): string {
  if (process.env.VERCEL) {
    return "/tmp/ai-beyond-ai-tools-store.json";
  }
  return path.join(process.cwd(), ".data", "articles.json");
}

async function readLocalStore(): Promise<LocalStoreData> {
  const filePath = getLocalFilePath();
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      articles: Array.isArray(parsed.articles) ? parsed.articles : [],
      googleRefreshToken:
        typeof parsed.googleRefreshToken === "string"
          ? parsed.googleRefreshToken
          : undefined,
      blueskyAccount:
        parsed.blueskyAccount &&
        typeof parsed.blueskyAccount.handle === "string" &&
        typeof parsed.blueskyAccount.appPasswordEncrypted === "string"
          ? parsed.blueskyAccount
          : undefined,
      mastodonAccount:
        parsed.mastodonAccount &&
        typeof parsed.mastodonAccount.instanceUrl === "string" &&
        typeof parsed.mastodonAccount.accessTokenEncrypted === "string"
          ? parsed.mastodonAccount
          : undefined,
      facebookPage:
        parsed.facebookPage &&
        typeof parsed.facebookPage.pageId === "string" &&
        typeof parsed.facebookPage.pageAccessTokenEncrypted === "string"
          ? parsed.facebookPage
          : undefined,
      telegramChannel:
        parsed.telegramChannel &&
        typeof parsed.telegramChannel.chatId === "string" &&
        typeof parsed.telegramChannel.botTokenEncrypted === "string"
          ? parsed.telegramChannel
          : undefined,
      geminiApiKeys: Array.isArray(parsed.geminiApiKeys)
        ? parsed.geminiApiKeys
        : [],
      cloudflareAccounts: Array.isArray(parsed.cloudflareAccounts)
        ? parsed.cloudflareAccounts
        : [],
    };
  } catch {
    return { articles: [] };
  }
}

async function writeLocalStore(data: LocalStoreData): Promise<void> {
  const filePath = getLocalFilePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

export async function listArticles(): Promise<ArticleRecord[]> {
  const redis = getRedisClient();
  let articles: ArticleRecord[] = [];
  if (redis) {
    const stored = await redis.get<ArticleRecord[]>(ARTICLES_KEY);
    articles = Array.isArray(stored) ? stored : [];
  } else {
    const store = await readLocalStore();
    articles = store.articles;
  }

  return [...articles].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getArticle(id: string): Promise<ArticleRecord | null> {
  const articles = await listArticles();
  return articles.find((item) => item.id === id) ?? null;
}

export async function saveArticle(article: ArticleRecord): Promise<ArticleRecord> {
  const redis = getRedisClient();
  if (redis) {
    const existing = (await redis.get<ArticleRecord[]>(ARTICLES_KEY)) ?? [];
    const idx = existing.findIndex((item) => item.id === article.id);
    const updated =
      idx >= 0
        ? existing.map((item, i) => (i === idx ? article : item))
        : [article, ...existing];
    await redis.set(ARTICLES_KEY, updated);
    return article;
  }

  const store = await readLocalStore();
  const idx = store.articles.findIndex((item) => item.id === article.id);
  if (idx >= 0) {
    store.articles[idx] = article;
  } else {
    store.articles.unshift(article);
  }
  await writeLocalStore(store);
  return article;
}

export async function deleteArticle(id: string): Promise<boolean> {
  const redis = getRedisClient();
  if (redis) {
    const existing = (await redis.get<ArticleRecord[]>(ARTICLES_KEY)) ?? [];
    const filtered = existing.filter((item) => item.id !== id);
    if (filtered.length === existing.length) return false;
    await redis.set(ARTICLES_KEY, filtered);
    return true;
  }

  const store = await readLocalStore();
  const filtered = store.articles.filter((item) => item.id !== id);
  if (filtered.length === store.articles.length) return false;
  store.articles = filtered;
  await writeLocalStore(store);
  return true;
}

function normalizeToolKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function tokenizeHeadline(text: string): Set<string> {
  const stopWords = new Set([
    "the", "and", "for", "with", "that", "this", "from", "into", "over",
    "new", "says", "how", "why", "what", "when", "will", "are", "was",
    "has", "have", "about", "amid", "after", "more", "than", "its",
  ]);
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  return new Set(words);
}

export function isSimilarHeadline(a: string, b: string): boolean {
  const normA = normalizeToolKey(a);
  const normB = normalizeToolKey(b);
  if (!normA || !normB) return false;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) {
    return true;
  }
  const tokensA = tokenizeHeadline(a);
  const tokensB = tokenizeHeadline(b);
  if (tokensA.size === 0 || tokensB.size === 0) return false;
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const minSize = Math.min(tokensA.size, tokensB.size);
  return overlap >= 3 && overlap / minSize >= 0.55;
}

export async function findDuplicateArticles(
  toolName: string,
  youtubeVideoId: string
): Promise<ArticleRecord[]> {
  const articles = await listArticles();
  const normalizedTarget = normalizeToolKey(toolName);

  return articles.filter((item) => {
    const sameVideo =
      Boolean(youtubeVideoId) && item.youtubeVideoId === youtubeVideoId;
    const sameTool = normalizeToolKey(item.toolName) === normalizedTarget;
    return sameVideo || sameTool;
  });
}

export async function findDuplicateNewsArticles(
  headline: string,
  sourceUrl: string
): Promise<ArticleRecord[]> {
  const articles = await listArticles();
  const cleanUrl = sourceUrl.trim().replace(/\/+$/, "").toLowerCase();

  return articles.filter((item) => {
    if (cleanUrl && item.sourceUrl) {
      const existingUrl = item.sourceUrl.trim().replace(/\/+$/, "").toLowerCase();
      if (existingUrl === cleanUrl) return true;
    }
    return (
      isSimilarHeadline(item.toolName, headline) ||
      isSimilarHeadline(item.seo.seoTitle, headline)
    );
  });
}

const REVOKED_OAUTH_SENTINEL = "__REVOKED__";

export async function saveOAuthRefreshToken(refreshToken: string): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(OAUTH_TOKEN_KEY, refreshToken);
    return;
  }
  const store = await readLocalStore();
  store.googleRefreshToken = refreshToken;
  await writeLocalStore(store);
}

export async function clearOAuthRefreshToken(): Promise<void> {
  const hasEnvToken = Boolean(process.env.GOOGLE_REFRESH_TOKEN?.trim());
  const redis = getRedisClient();
  if (redis) {
    if (hasEnvToken) {
      await redis.set(OAUTH_TOKEN_KEY, REVOKED_OAUTH_SENTINEL);
    } else {
      await redis.del(OAUTH_TOKEN_KEY);
    }
    return;
  }
  const store = await readLocalStore();
  if (hasEnvToken) {
    store.googleRefreshToken = REVOKED_OAUTH_SENTINEL;
  } else {
    delete store.googleRefreshToken;
  }
  await writeLocalStore(store);
}

export async function getStoredOAuthRefreshToken(): Promise<string | null> {
  const redis = getRedisClient();
  if (redis) {
    const stored = (await redis.get<string>(OAUTH_TOKEN_KEY))?.trim();
    if (stored === REVOKED_OAUTH_SENTINEL) return null;
    if (stored) return stored;
  } else {
    const store = await readLocalStore();
    const stored = store.googleRefreshToken?.trim();
    if (stored === REVOKED_OAUTH_SENTINEL) return null;
    if (stored) return stored;
  }

  const envToken = process.env.GOOGLE_REFRESH_TOKEN?.trim();
  return envToken || null;
}

export async function saveBlueskyAccount(
  account: BlueskyAccountStored
): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(BLUESKY_ACCOUNT_KEY, account);
    return;
  }
  const store = await readLocalStore();
  store.blueskyAccount = account;
  await writeLocalStore(store);
}

export async function getBlueskyAccount(): Promise<BlueskyAccountStored | null> {
  const redis = getRedisClient();
  if (redis) {
    const stored = await redis.get<BlueskyAccountStored>(BLUESKY_ACCOUNT_KEY);
    return stored && stored.handle ? stored : null;
  }
  const store = await readLocalStore();
  return store.blueskyAccount ?? null;
}

export async function deleteBlueskyAccount(): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.del(BLUESKY_ACCOUNT_KEY);
    return;
  }
  const store = await readLocalStore();
  delete store.blueskyAccount;
  await writeLocalStore(store);
}

export async function saveMastodonAccount(
  account: MastodonAccountStored
): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(MASTODON_ACCOUNT_KEY, account);
    return;
  }
  const store = await readLocalStore();
  store.mastodonAccount = account;
  await writeLocalStore(store);
}

export async function getMastodonAccount(): Promise<MastodonAccountStored | null> {
  const redis = getRedisClient();
  if (redis) {
    const stored = await redis.get<MastodonAccountStored>(MASTODON_ACCOUNT_KEY);
    return stored && stored.instanceUrl && stored.accessTokenEncrypted ? stored : null;
  }
  const store = await readLocalStore();
  return store.mastodonAccount ?? null;
}

export async function deleteMastodonAccount(): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.del(MASTODON_ACCOUNT_KEY);
    return;
  }
  const store = await readLocalStore();
  delete store.mastodonAccount;
  await writeLocalStore(store);
}

export async function saveFacebookPage(
  page: FacebookPageStored
): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(FACEBOOK_PAGE_KEY, page);
    return;
  }
  const store = await readLocalStore();
  store.facebookPage = page;
  await writeLocalStore(store);
}

export async function getFacebookPage(): Promise<FacebookPageStored | null> {
  const redis = getRedisClient();
  if (redis) {
    const stored = await redis.get<FacebookPageStored>(FACEBOOK_PAGE_KEY);
    return stored && stored.pageId && stored.pageAccessTokenEncrypted ? stored : null;
  }
  const store = await readLocalStore();
  return store.facebookPage ?? null;
}

export async function deleteFacebookPage(): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.del(FACEBOOK_PAGE_KEY);
    return;
  }
  const store = await readLocalStore();
  delete store.facebookPage;
  await writeLocalStore(store);
}

export async function saveTelegramChannel(
  channel: TelegramChannelStored
): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(TELEGRAM_CHANNEL_KEY, channel);
    return;
  }
  const store = await readLocalStore();
  store.telegramChannel = channel;
  await writeLocalStore(store);
}

export async function getTelegramChannel(): Promise<TelegramChannelStored | null> {
  const redis = getRedisClient();
  if (redis) {
    const stored = await redis.get<TelegramChannelStored>(TELEGRAM_CHANNEL_KEY);
    return stored && stored.chatId && stored.botTokenEncrypted ? stored : null;
  }
  const store = await readLocalStore();
  return store.telegramChannel ?? null;
}

export async function deleteTelegramChannel(): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.del(TELEGRAM_CHANNEL_KEY);
    return;
  }
  const store = await readLocalStore();
  delete store.telegramChannel;
  await writeLocalStore(store);
}

export async function listStoredGeminiKeys(): Promise<GeminiApiKeyStored[]> {
  const redis = getRedisClient();
  if (redis) {
    const stored = await redis.get<GeminiApiKeyStored[]>(GEMINI_KEYS_STORAGE_KEY);
    return Array.isArray(stored) ? stored : [];
  }
  const store = await readLocalStore();
  return Array.isArray(store.geminiApiKeys) ? store.geminiApiKeys : [];
}

export async function saveStoredGeminiKeys(
  keys: GeminiApiKeyStored[]
): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(GEMINI_KEYS_STORAGE_KEY, keys);
    return;
  }
  const store = await readLocalStore();
  store.geminiApiKeys = keys;
  await writeLocalStore(store);
}

export async function listStoredCloudflareAccounts(): Promise<
  CloudflareCredentialStored[]
> {
  const redis = getRedisClient();
  if (redis) {
    const stored = await redis.get<CloudflareCredentialStored[]>(
      CLOUDFLARE_ACCOUNTS_STORAGE_KEY
    );
    return Array.isArray(stored) ? stored : [];
  }
  const store = await readLocalStore();
  return Array.isArray(store.cloudflareAccounts) ? store.cloudflareAccounts : [];
}

export async function saveStoredCloudflareAccounts(
  accounts: CloudflareCredentialStored[]
): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(CLOUDFLARE_ACCOUNTS_STORAGE_KEY, accounts);
    return;
  }
  const store = await readLocalStore();
  store.cloudflareAccounts = accounts;
  await writeLocalStore(store);
}
