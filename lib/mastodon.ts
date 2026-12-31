import { decryptSecret } from "./crypto";
import { countGraphemes, getBlueskyTagsForArticle } from "./bluesky";
import type { ArticleRecord, MastodonAccountStored } from "./types";

const DEFAULT_MASTODON_INSTANCE = "https://mastodon.social";
const MASTODON_MAX_CHARS = 500;
const MASTODON_MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export function normalizeMastodonInstanceUrl(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_MASTODON_INSTANCE;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(candidate);
  if (parsed.protocol !== "https:") {
    throw new Error("Mastodon instance URL must use https://");
  }
  return parsed.origin;
}

export interface MastodonVerifyResponse {
  id: string;
  username: string;
  acct: string;
  displayName?: string;
  profileUrl: string;
  instanceUrl: string;
}

export async function verifyMastodonCredentials(params: {
  instanceUrl?: string;
  accessToken: string;
}): Promise<MastodonVerifyResponse> {
  const instanceUrl = normalizeMastodonInstanceUrl(params.instanceUrl);
  const accessToken = params.accessToken.trim();

  const res = await fetch(`${instanceUrl}/api/v1/accounts/verify_credentials`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(12000),
  });

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    username?: string;
    acct?: string;
    display_name?: string;
    url?: string;
    error?: string;
  };

  if (!res.ok || !data.id || !data.username) {
    throw new Error(
      data.error ||
        "Mastodon authentication failed. Check your Instance URL and Access Token (ensure read:accounts, write:statuses, and write:media scopes are enabled)."
    );
  }

  return {
    id: String(data.id),
    username: data.username,
    acct: data.acct || data.username,
    displayName: data.display_name?.trim() || undefined,
    profileUrl: data.url || `${instanceUrl}/@${data.username}`,
    instanceUrl,
  };
}

function getCloudinaryOptimizedImageUrl(rawUrl: string): string {
  if (rawUrl.includes("res.cloudinary.com") && rawUrl.includes("/upload/")) {
    return rawUrl.replace(
      "/upload/",
      "/upload/w_1200,h_675,c_fill,q_auto:good,f_jpg/"
    );
  }
  return rawUrl;
}

async function uploadMediaToMastodon(params: {
  instanceUrl: string;
  accessToken: string;
  imageUrl: string;
  imageAltText?: string;
}): Promise<string | null> {
  const { instanceUrl, accessToken, imageUrl, imageAltText } = params;
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return null;

  const optimizedUrl = getCloudinaryOptimizedImageUrl(imageUrl);
  let imgRes = await fetch(optimizedUrl, { signal: AbortSignal.timeout(12000) });
  if (!imgRes.ok && optimizedUrl !== imageUrl) {
    imgRes = await fetch(imageUrl, { signal: AbortSignal.timeout(12000) });
  }
  if (!imgRes.ok) {
    throw new Error("Could not download featured image to attach to Mastodon.");
  }

  const contentType = imgRes.headers.get("content-type") || "image/jpeg";
  const buffer = Buffer.from(await imgRes.arrayBuffer());
  if (buffer.byteLength > MASTODON_MAX_IMAGE_BYTES) {
    throw new Error("Featured image exceeds Mastodon's 8 MB upload limit.");
  }

  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const alt = (imageAltText || "Featured editorial graphic from Quant Post").slice(0, 400);

  const buildForm = () => {
    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(buffer)], { type: contentType }),
      `quantpost-cover.${ext}`
    );
    form.append("description", alt);
    return form;
  };

  let uploadRes = await fetch(`${instanceUrl}/api/v2/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: buildForm(),
    signal: AbortSignal.timeout(20000),
  });

  if (uploadRes.status === 404 || uploadRes.status === 405) {
    uploadRes = await fetch(`${instanceUrl}/api/v1/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: buildForm(),
      signal: AbortSignal.timeout(20000),
    });
  }

  const data = (await uploadRes.json().catch(() => ({}))) as {
    id?: string;
    error?: string;
  };

  if (!uploadRes.ok || !data.id) {
    throw new Error(
      data.error ||
        "Mastodon failed to upload featured image. Ensure the token has the write:media scope."
    );
  }

  // Mastodon v2 returns HTTP 202 while processing asynchronously
  if (uploadRes.status === 202) {
    for (let attempt = 0; attempt < 5; attempt++) {
      await new Promise((r) => setTimeout(r, 700));
      const checkRes = await fetch(`${instanceUrl}/api/v1/media/${encodeURIComponent(data.id)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(6000),
      });
      if (checkRes.status === 200) {
        break;
      }
    }
  }

  return String(data.id);
}

export function buildFallbackMastodonText(
  article: ArticleRecord,
  telegramUrl?: string
): string {
  const url = article.bloggerUrl?.trim() || "";
  const tg = telegramUrl?.trim() || "";
  const category = article.newsCategory ?? article.contentType;
  const isTool = !category || category === "ai-tools";
  const tags = getBlueskyTagsForArticle(article);
  const urlPart = url
    ? `\n\n${isTool ? "Read the full guide" : "Read the full story"}:\n${url}`
    : "";
  const tgPart = tg
    ? `\n\n⚡ Want breaking updates faster? Join our Telegram channel: ${tg}`
    : "";
  const suffix = `${urlPart}${tgPart}\n\n${tags}`;

  const suffixLen = countGraphemes(suffix);
  const maxHookLen = Math.max(60, MASTODON_MAX_CHARS - suffixLen - 4);
  const rawTitle = article.seo.seoTitle.trim();
  const rawMeta = article.seo.metaDescription.trim();

  let hook = `${isTool ? "⚡" : "🚨"} ${rawTitle}\n\n${rawMeta}`;
  if (countGraphemes(hook) > maxHookLen) {
    hook = `${isTool ? "⚡" : "🚨"} ${rawTitle}`;
  }
  if (countGraphemes(hook) > maxHookLen) {
    hook = Array.from(hook).slice(0, maxHookLen - 1).join("") + "…";
  }

  return `${hook}${suffix}`.trim();
}

export async function publishPostToMastodon(params: {
  account: MastodonAccountStored;
  text: string;
  imageUrl?: string;
  imageAltText?: string;
}): Promise<{ id: string; postUrl: string }> {
  const { account, text, imageUrl, imageAltText } = params;
  const trimmedText = text.trim();
  if (Array.from(trimmedText).length > MASTODON_MAX_CHARS) {
    throw new Error(
      `Mastodon post exceeds ${MASTODON_MAX_CHARS} characters. Please shorten the text.`
    );
  }

  const accessToken = decryptSecret(account.accessTokenEncrypted);
  const instanceUrl = normalizeMastodonInstanceUrl(account.instanceUrl);

  const mediaId = imageUrl
    ? await uploadMediaToMastodon({
        instanceUrl,
        accessToken,
        imageUrl,
        imageAltText,
      })
    : null;

  const statusBody: Record<string, unknown> = {
    status: trimmedText,
    visibility: "public",
    language: "en",
  };
  if (mediaId) {
    statusBody.media_ids = [mediaId];
  }

  const postRes = await fetch(`${instanceUrl}/api/v1/statuses`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(statusBody),
    signal: AbortSignal.timeout(15000),
  });

  const postData = (await postRes.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    uri?: string;
    error?: string;
  };

  if (!postRes.ok || !postData.id) {
    throw new Error(
      postData.error ||
        "Failed to publish status to Mastodon. Check that write:statuses scope is enabled."
    );
  }

  const postUrl =
    postData.url || `${instanceUrl}/@${account.username}/${postData.id}`;

  return {
    id: String(postData.id),
    postUrl,
  };
}
