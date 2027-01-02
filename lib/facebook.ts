import { decryptSecret } from "./crypto";
import { getBlueskyTagsForArticle } from "./bluesky";
import type { ArticleRecord, FacebookPageStored, SocialPostAngle } from "./types";
import { buildTrackedArticleUrl, getSocialAngleMeta } from "./utm";

const FACEBOOK_GRAPH_BASE = "https://graph.facebook.com/v21.0";

interface GraphErrorPayload {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
  };
}

function formatGraphError(payload: unknown, fallback: string): string {
  const err = (payload as GraphErrorPayload | null)?.error;
  if (err?.message) {
    if (err.code === 190) {
      return `Facebook token expired or invalid (${err.message}). Generate a fresh Page Access Token in Meta Graph API Explorer.`;
    }
    if (err.code === 200 || err.code === 10) {
      return `Missing Facebook permission (${err.message}). Ensure pages_manage_posts and pages_read_engagement are granted.`;
    }
    return err.message;
  }
  return fallback;
}

export interface FacebookVerifyResponse {
  pageId: string;
  pageName: string;
  username?: string;
  pageUrl?: string;
}

export async function verifyFacebookPage(params: {
  pageId: string;
  pageAccessToken: string;
}): Promise<FacebookVerifyResponse> {
  const pageId = params.pageId.trim();
  const pageAccessToken = params.pageAccessToken.trim();

  const url = `${FACEBOOK_GRAPH_BASE}/${encodeURIComponent(
    pageId
  )}?fields=id,name,username,link&access_token=${encodeURIComponent(
    pageAccessToken
  )}`;

  const res = await fetch(url, {
    method: "GET",
    signal: AbortSignal.timeout(12000),
  });

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    username?: string;
    link?: string;
  } & GraphErrorPayload;

  if (!res.ok || !data.id || !data.name) {
    throw new Error(
      formatGraphError(
        data,
        "Facebook Page verification failed. Check your Page ID and Page Access Token."
      )
    );
  }

  const pageUrl =
    data.link ||
    (data.username
      ? `https://www.facebook.com/${data.username}`
      : `https://www.facebook.com/${data.id}`);

  return {
    pageId: String(data.id),
    pageName: data.name,
    username: data.username,
    pageUrl,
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

export function buildFallbackFacebookText(
  article: ArticleRecord,
  telegramUrl?: string,
  options?: { angle?: SocialPostAngle; includeUtm?: boolean }
): string {
  const category = article.newsCategory ?? article.contentType;
  const isTool = !category || category === "ai-tools";
  const url = buildTrackedArticleUrl(article.bloggerUrl, {
    platform: "facebook",
    angle: options?.angle,
    slug: article.seo.urlSlug,
    category,
    includeUtm: options?.includeUtm ?? true,
  });
  const tg = telegramUrl?.trim() || "";
  const tags = getBlueskyTagsForArticle(article);
  const rawTitle = article.seo.seoTitle.trim();
  const rawMeta = article.seo.metaDescription.trim();
  const anglePrefix = isTool
    ? "⚡"
    : getSocialAngleMeta(options?.angle).fallbackPrefix;

  const parts = [
    `${anglePrefix} ${rawTitle}`,
    rawMeta,
    url
      ? `${isTool ? "Read the full breakdown & video guide here" : "Read the full report on Quant Post"}:\n${url}`
      : "",
    tg
      ? `📲 Want breaking updates the moment they drop? Join our Telegram channel:\n${tg}`
      : "",
    tags,
  ].filter(Boolean);

  return parts.join("\n\n").trim();
}

async function resolveFacebookPermalink(
  objectId: string,
  pageAccessToken: string,
  pageId: string
): Promise<string> {
  try {
    const res = await fetch(
      `${FACEBOOK_GRAPH_BASE}/${encodeURIComponent(
        objectId
      )}?fields=permalink_url&access_token=${encodeURIComponent(pageAccessToken)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (res.ok) {
      const json = (await res.json()) as { permalink_url?: string };
      if (json.permalink_url) {
        return json.permalink_url;
      }
    }
  } catch {
    // Non-fatal fallback
  }

  if (objectId.includes("_")) {
    const [, postSuffix] = objectId.split("_");
    if (postSuffix) {
      return `https://www.facebook.com/${pageId}/posts/${postSuffix}`;
    }
  }
  return `https://www.facebook.com/${objectId}`;
}

export async function publishPostToFacebookPage(params: {
  page: FacebookPageStored;
  text: string;
  imageUrl?: string;
  linkUrl?: string;
}): Promise<{ id: string; postUrl: string }> {
  const { page, text, imageUrl, linkUrl } = params;
  const trimmedText = text.trim();
  const accessToken = decryptSecret(page.pageAccessTokenEncrypted);

  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    const optimizedImageUrl = getCloudinaryOptimizedImageUrl(imageUrl);
    const body = new URLSearchParams({
      url: optimizedImageUrl,
      caption: trimmedText,
      access_token: accessToken,
    });

    const photoRes = await fetch(
      `${FACEBOOK_GRAPH_BASE}/${encodeURIComponent(page.pageId)}/photos`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: AbortSignal.timeout(20000),
      }
    );

    const photoData = (await photoRes.json().catch(() => ({}))) as {
      id?: string;
      post_id?: string;
    } & GraphErrorPayload;

    if (!photoRes.ok || (!photoData.post_id && !photoData.id)) {
      throw new Error(
        formatGraphError(
          photoData,
          "Failed to publish photo post to Facebook Page."
        )
      );
    }

    const postId = photoData.post_id || photoData.id || "";
    const postUrl = await resolveFacebookPermalink(
      postId,
      accessToken,
      page.pageId
    );
    return { id: postId, postUrl };
  }

  const feedBody = new URLSearchParams({
    message: trimmedText,
    access_token: accessToken,
  });
  if (linkUrl && /^https?:\/\//i.test(linkUrl)) {
    feedBody.set("link", linkUrl);
  }

  const feedRes = await fetch(
    `${FACEBOOK_GRAPH_BASE}/${encodeURIComponent(page.pageId)}/feed`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: feedBody.toString(),
      signal: AbortSignal.timeout(15000),
    }
  );

  const feedData = (await feedRes.json().catch(() => ({}))) as {
    id?: string;
  } & GraphErrorPayload;

  if (!feedRes.ok || !feedData.id) {
    throw new Error(
      formatGraphError(feedData, "Failed to publish post to Facebook Page.")
    );
  }

  const postUrl = await resolveFacebookPermalink(
    feedData.id,
    accessToken,
    page.pageId
  );

  return { id: feedData.id, postUrl };
}
