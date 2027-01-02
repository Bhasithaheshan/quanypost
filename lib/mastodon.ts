import { decryptSecret } from "./crypto";
import { countGraphemes, getBlueskyTagsForArticle } from "./bluesky";
import type { ArticleRecord, MastodonAccountStored, SocialPostAngle } from "./types";
import { buildTrackedArticleUrl, getSocialAngleMeta } from "./utm";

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

function extractMastodonError(
  data: { error?: string; error_description?: string; details?: unknown } | null | undefined,
  fallback: string
): string {
  const msg = data?.error_description?.trim() || data?.error?.trim();
  return msg || fallback;
}

function clampMastodonTextInternal(text: string): string {
  const chars = Array.from(text.trim());
  if (chars.length <= MASTODON_MAX_CHARS) return chars.join("");
  return chars.slice(0, MASTODON_MAX_CHARS - 1).join("").trimEnd() + "…";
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
    throw new Error(`Could not download featured image (${imgRes.status}) to attach to Mastodon.`);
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
    error_description?: string;
  };

  if (!uploadRes.ok || !data.id) {
    throw new Error(
      extractMastodonError(
        data,
        `Mastodon failed to upload featured image (HTTP ${uploadRes.status}). Ensure the token has the write:media scope.`
      )
    );
  }

  // Mastodon v2 returns HTTP 202 while transcoding asynchronously — poll until 200.
  if (uploadRes.status === 202) {
    let processed = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((r) => setTimeout(r, 900));
      const checkRes = await fetch(`${instanceUrl}/api/v1/media/${encodeURIComponent(data.id)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(6000),
      });
      if (checkRes.status === 200) {
        processed = true;
        break;
      }
      if (checkRes.status >= 400) {
        const errData = (await checkRes.json().catch(() => ({}))) as {
          error?: string;
          error_description?: string;
        };
        throw new Error(
          extractMastodonError(
            errData,
            `Mastodon rejected uploaded image during processing (HTTP ${checkRes.status}).`
          )
        );
      }
    }
    if (!processed) {
      // Give Mastodon one final beat before status creation; status endpoint also retries on 422 processing.
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  return String(data.id);
}

export function buildFallbackMastodonText(
  article: ArticleRecord,
  telegramUrl?: string,
  options?: { angle?: SocialPostAngle; includeUtm?: boolean }
): string {
  const category = article.newsCategory ?? article.contentType;
  const isTool = !category || category === "ai-tools";
  const url = buildTrackedArticleUrl(article.bloggerUrl, {
    platform: "mastodon",
    angle: options?.angle,
    slug: article.seo.urlSlug,
    category,
    includeUtm: options?.includeUtm ?? true,
  });
  const tg = telegramUrl?.trim() || "";
  const tags = getBlueskyTagsForArticle(article);
  const urlPart = url
    ? `\n\n${isTool ? "Read the full guide" : "Read the full story"}:\n${url}`
    : "";
  const tgPart = tg
    ? `\n\n⚡ Want breaking updates faster? Join our Telegram channel: ${tg}`
    : "";
  const suffix = `${urlPart}${tgPart}\n\n${tags}`;

  const suffixLen = Math.max(countGraphemes(suffix), Array.from(suffix).length);
  const maxHookLen = Math.max(60, MASTODON_MAX_CHARS - suffixLen - 4);
  const rawTitle = article.seo.seoTitle.trim();
  const rawMeta = article.seo.metaDescription.trim();
  const anglePrefix = isTool
    ? "⚡"
    : getSocialAngleMeta(options?.angle).fallbackPrefix;

  let hook = `${anglePrefix} ${rawTitle}\n\n${rawMeta}`;
  if (Math.max(countGraphemes(hook), Array.from(hook).length) > maxHookLen) {
    hook = `${anglePrefix} ${rawTitle}`;
  }
  if (Array.from(hook).length > maxHookLen) {
    hook = Array.from(hook).slice(0, maxHookLen - 1).join("").trimEnd() + "…";
  }

  return clampMastodonTextInternal(`${hook}${suffix}`.trim());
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

  const postStatus = async (body: Record<string, unknown>) => {
    const res = await fetch(`${instanceUrl}/api/v1/statuses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      uri?: string;
      error?: string;
      error_description?: string;
    };
    return { res, data };
  };

  let { res: postRes, data: postData } = await postStatus(statusBody);

  // Retry up to 2 times if Mastodon media attachment is still finishing asynchronous processing
  for (let retry = 0; retry < 2 && postRes.status === 422; retry++) {
    const errText = extractMastodonError(postData, "");
    if (/processing|not finished|pending/i.test(errText)) {
      await new Promise((r) => setTimeout(r, 2000));
      ({ res: postRes, data: postData } = await postStatus(statusBody));
      continue;
    }
    if (/language/i.test(errText) && "language" in statusBody) {
      const withoutLang = { ...statusBody };
      delete withoutLang.language;
      ({ res: postRes, data: postData } = await postStatus(withoutLang));
      continue;
    }
    break;
  }

  if (!postRes.ok || !postData.id) {
    throw new Error(
      extractMastodonError(
        postData,
        `Failed to publish status to Mastodon (HTTP ${postRes.status}). Check that write:statuses scope is enabled.`
      )
    );
  }

  const postUrl =
    postData.url || `${instanceUrl}/@${account.username}/${postData.id}`;

  return {
    id: String(postData.id),
    postUrl,
  };
}
