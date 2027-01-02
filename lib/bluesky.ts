import { decryptSecret } from "./crypto";
import type { ArticleRecord, BlueskyAccountStored, SocialPostAngle } from "./types";
import { buildTrackedArticleUrl, getSocialAngleMeta } from "./utm";

const DEFAULT_PDS_URL = "https://bsky.social";
const BLUESKY_MAX_GRAPHEMES = 300;
const BLUESKY_MAX_IMAGE_BYTES = 970_000; // PDS uploadBlob hard limit is ~976.56 KB

export function normalizeBlueskyHandle(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, "").toLowerCase();
  if (!cleaned.includes(".")) {
    return `${cleaned}.bsky.social`;
  }
  return cleaned;
}

export function normalizePdsUrl(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_PDS_URL;
  return trimmed.replace(/\/+$/, "");
}

export function countGraphemes(text: string): number {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
    let count = 0;
    for (const _seg of segmenter.segment(text)) {
      void _seg;
      count++;
    }
    return count;
  }
  return Array.from(text).length;
}

export interface BlueskySessionResponse {
  accessJwt: string;
  refreshJwt: string;
  handle: string;
  did: string;
}

export async function createBlueskySession(params: {
  handle: string;
  appPassword: string;
  pdsUrl?: string;
}): Promise<{ session: BlueskySessionResponse; displayName?: string; pdsUrl: string }> {
  const pdsUrl = normalizePdsUrl(params.pdsUrl);
  const identifier = normalizeBlueskyHandle(params.handle);

  const res = await fetch(`${pdsUrl}/xrpc/com.atproto.server.createSession`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      identifier,
      password: params.appPassword.trim(),
    }),
    signal: AbortSignal.timeout(12000),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<BlueskySessionResponse> & {
    error?: string;
    message?: string;
  };

  if (!res.ok || !data.accessJwt || !data.did) {
    throw new Error(
      data.message ||
        data.error ||
        "Bluesky authentication failed. Check your handle and App Password."
    );
  }

  let displayName: string | undefined;
  try {
    const profileRes = await fetch(
      `${pdsUrl}/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(data.did)}`,
      {
        headers: { Authorization: `Bearer ${data.accessJwt}` },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as { displayName?: string };
      displayName = profile.displayName?.trim() || undefined;
    }
  } catch {
    // Non-fatal; handle is still valid
  }

  return {
    session: {
      accessJwt: data.accessJwt,
      refreshJwt: data.refreshJwt ?? "",
      handle: data.handle ?? identifier,
      did: data.did,
    },
    displayName,
    pdsUrl,
  };
}

interface BlueskyFacet {
  index: {
    byteStart: number;
    byteEnd: number;
  };
  features: Array<
    | { $type: "app.bsky.richtext.facet#link"; uri: string }
    | { $type: "app.bsky.richtext.facet#tag"; tag: string }
  >;
}

/**
 * Extracts clickable links and #hashtags using exact UTF-8 byte offsets
 * required by AT Protocol rich-text facets.
 */
export function extractBlueskyFacets(text: string): BlueskyFacet[] {
  const facets: BlueskyFacet[] = [];

  // Match URLs
  const urlRegex = /https?:\/\/[^\s)\]]+/g;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(text)) !== null) {
    const uri = match[0].replace(/[.,!?;:]+$/, "");
    const byteStart = Buffer.byteLength(text.slice(0, match.index), "utf8");
    const byteEnd = byteStart + Buffer.byteLength(uri, "utf8");
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: "app.bsky.richtext.facet#link", uri }],
    });
  }

  // Match hashtags (#AI, #AITools, #AINews, etc.)
  const tagRegex = /(?:^|\s)(#([a-zA-Z0-9_]{1,64}))/g;
  while ((match = tagRegex.exec(text)) !== null) {
    const hashToken = match[1];
    const tagValue = match[2];
    const tokenOffset = match[0].indexOf(hashToken);
    const charStart = match.index + tokenOffset;
    const byteStart = Buffer.byteLength(text.slice(0, charStart), "utf8");
    const byteEnd = byteStart + Buffer.byteLength(hashToken, "utf8");
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: "app.bsky.richtext.facet#tag", tag: tagValue }],
    });
  }

  facets.sort((a, b) => a.index.byteStart - b.index.byteStart);
  return facets;
}

function getCloudinaryOptimizedImageUrl(rawUrl: string): string {
  // Ensure image stays under Bluesky's ~976KB blob cap while staying crisp 16:9
  if (rawUrl.includes("res.cloudinary.com") && rawUrl.includes("/upload/")) {
    return rawUrl.replace(
      "/upload/",
      "/upload/w_1200,h_675,c_fill,q_auto:good,f_jpg/"
    );
  }
  return rawUrl;
}

async function uploadImageToBluesky(params: {
  pdsUrl: string;
  accessJwt: string;
  imageUrl: string;
}): Promise<Record<string, unknown> | null> {
  const { pdsUrl, accessJwt, imageUrl } = params;
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return null;

  const optimizedUrl = getCloudinaryOptimizedImageUrl(imageUrl);
  let imgRes = await fetch(optimizedUrl, { signal: AbortSignal.timeout(12000) });
  if (!imgRes.ok && optimizedUrl !== imageUrl) {
    imgRes = await fetch(imageUrl, { signal: AbortSignal.timeout(12000) });
  }
  if (!imgRes.ok) {
    throw new Error("Could not download featured image to attach to Bluesky.");
  }

  const contentType = imgRes.headers.get("content-type") || "image/jpeg";
  const buffer = Buffer.from(await imgRes.arrayBuffer());

  if (buffer.byteLength > BLUESKY_MAX_IMAGE_BYTES) {
    // Retry with lower Cloudinary quality if available
    if (imageUrl.includes("res.cloudinary.com") && imageUrl.includes("/upload/")) {
      const ecoUrl = imageUrl.replace(
        "/upload/",
        "/upload/w_1024,h_576,c_fill,q_auto:low,f_jpg/"
      );
      const ecoRes = await fetch(ecoUrl, { signal: AbortSignal.timeout(12000) });
      if (ecoRes.ok) {
        const ecoBuf = Buffer.from(await ecoRes.arrayBuffer());
        if (ecoBuf.byteLength <= BLUESKY_MAX_IMAGE_BYTES) {
          return uploadBlobBytes(pdsUrl, accessJwt, ecoBuf, "image/jpeg");
        }
      }
    }
    throw new Error(
      "Featured image exceeds Bluesky's 976 KB image limit. Re-upload a smaller JPG/PNG."
    );
  }

  return uploadBlobBytes(pdsUrl, accessJwt, buffer, contentType);
}

async function uploadBlobBytes(
  pdsUrl: string,
  accessJwt: string,
  buffer: Buffer,
  mimeType: string
): Promise<Record<string, unknown>> {
  const uploadRes = await fetch(`${pdsUrl}/xrpc/com.atproto.repo.uploadBlob`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessJwt}`,
      "Content-Type": mimeType,
    },
    body: new Uint8Array(buffer),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await uploadRes.json().catch(() => ({}))) as {
    blob?: Record<string, unknown>;
    message?: string;
    error?: string;
  };

  if (!uploadRes.ok || !data.blob) {
    throw new Error(
      data.message || data.error || "Bluesky failed to upload featured image."
    );
  }

  return data.blob;
}

export function getBlueskyTagsForArticle(article: ArticleRecord): string {
  const category = article.newsCategory ?? article.contentType;
  if (category === "financial-news") {
    const sub = article.newsSubcategory?.trim().toLowerCase();
    if (sub === "cryptocurrency") return "#Crypto #Bitcoin";
    if (sub === "forex") return "#Forex #Markets";
    if (sub === "stock-market") return "#StockMarket #Finance";
    return "#FinancialNews #Markets";
  }
  if (category === "usa-uk-news") {
    const sub = article.newsSubcategory?.trim().toLowerCase();
    if (sub === "uk") return "#UKNews #BreakingNews";
    if (sub === "usa") return "#USNews #BreakingNews";
    return "#USNews #UKNews";
  }
  if (category === "ai-news") {
    return "#AINews #AI";
  }
  return "#AITools #AI";
}

function trimToGraphemeLimit(text: string, maxGraphemes: number): string {
  if (maxGraphemes <= 0) return "";
  if (countGraphemes(text) <= maxGraphemes) return text;
  const chars = Array.from(text);
  let sliceEnd = Math.min(chars.length, maxGraphemes - 1);
  while (sliceEnd > 0 && countGraphemes(chars.slice(0, sliceEnd).join("") + "…") > maxGraphemes) {
    sliceEnd--;
  }
  const clipped = chars.slice(0, sliceEnd).join("").trimEnd();
  // Avoid awkward cut mid-word when there's enough room
  const lastSpace = clipped.lastIndexOf(" ");
  const clean = lastSpace > Math.floor(sliceEnd * 0.6) ? clipped.slice(0, lastSpace).trimEnd() : clipped;
  return clean ? `${clean}…` : chars.slice(0, Math.max(1, maxGraphemes - 1)).join("") + "…";
}

/**
 * Computes the available Bluesky suffix and enforces the 300-grapheme hard limit.
 * Ensures the tracked blog URL stays intact while giving the hook meaningful room.
 */
export function buildBlueskySuffixAndBudget(params: {
  blogUrl?: string;
  telegramUrl?: string;
  tags: string;
  isTool?: boolean;
  minHookBudget?: number;
}): { suffix: string; maxHookGraphemes: number } {
  const { blogUrl = "", telegramUrl = "", tags, isTool = false, minHookBudget = 85 } = params;
  const primaryTag = tags.trim().split(/\s+/)[0] || "#QuantPost";
  const urlLabel = isTool ? "Read more" : "Read";

  const candidateSuffixes = [
    [
      blogUrl ? `\n\n${urlLabel}: ${blogUrl}` : "",
      telegramUrl ? `${blogUrl ? "\n" : "\n\n"}📲 Updates: ${telegramUrl}` : "",
      tags ? `\n\n${tags}` : "",
    ].join(""),
    [
      blogUrl ? `\n\n${urlLabel}: ${blogUrl}` : "",
      telegramUrl ? `${blogUrl ? "\n" : "\n\n"}📲 ${telegramUrl}` : "",
      primaryTag ? `\n\n${primaryTag}` : "",
    ].join(""),
    [
      blogUrl ? `\n\n${urlLabel}: ${blogUrl}` : "",
      tags ? `\n\n${tags}` : "",
    ].join(""),
    [
      blogUrl ? `\n\n${urlLabel}: ${blogUrl}` : "",
      primaryTag ? `\n\n${primaryTag}` : "",
    ].join(""),
    blogUrl ? `\n\n${blogUrl}` : "",
  ];

  const targetMax = 296;
  for (const candidate of candidateSuffixes) {
    const budget = targetMax - countGraphemes(candidate);
    if (budget >= minHookBudget) {
      return { suffix: candidate, maxHookGraphemes: budget };
    }
  }

  const tightest = candidateSuffixes[candidateSuffixes.length - 1];
  return {
    suffix: tightest,
    maxHookGraphemes: Math.max(20, targetMax - countGraphemes(tightest)),
  };
}

export function assembleBlueskyPost(params: {
  hook: string;
  blogUrl?: string;
  telegramUrl?: string;
  tags: string;
  isTool?: boolean;
}): string {
  const { hook, blogUrl, telegramUrl, tags, isTool } = params;
  const { suffix, maxHookGraphemes } = buildBlueskySuffixAndBudget({
    blogUrl,
    telegramUrl,
    tags,
    isTool,
  });
  const fittedHook = trimToGraphemeLimit(hook.trim(), maxHookGraphemes);
  const combined = `${fittedHook}${suffix}`.trim();
  if (countGraphemes(combined) <= BLUESKY_MAX_GRAPHEMES - 2) {
    return combined;
  }
  const hardBudget = Math.max(12, BLUESKY_MAX_GRAPHEMES - 2 - countGraphemes(suffix));
  return `${trimToGraphemeLimit(hook.trim(), hardBudget)}${suffix}`.trim();
}

export function buildFallbackBlueskyText(
  article: ArticleRecord,
  telegramUrl?: string,
  options?: { angle?: SocialPostAngle; includeUtm?: boolean }
): string {
  const category = article.newsCategory ?? article.contentType;
  const isTool = !category || category === "ai-tools";
  const url = buildTrackedArticleUrl(article.bloggerUrl, {
    platform: "bluesky",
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

  const { suffix, maxHookGraphemes } = buildBlueskySuffixAndBudget({
    blogUrl: url,
    telegramUrl: tg,
    tags,
    isTool,
  });

  let hook = `${anglePrefix} ${rawTitle}\n\n${rawMeta}`;
  if (countGraphemes(hook) > maxHookGraphemes) {
    hook = `${anglePrefix} ${rawTitle}`;
  }
  hook = trimToGraphemeLimit(hook, maxHookGraphemes);

  const result = `${hook}${suffix}`.trim();
  if (countGraphemes(result) > BLUESKY_MAX_GRAPHEMES) {
    return assembleBlueskyPost({ hook, blogUrl: url, telegramUrl: "", tags, isTool });
  }
  return result;
}

export async function publishPostToBluesky(params: {
  account: BlueskyAccountStored;
  text: string;
  imageUrl?: string;
  imageAltText?: string;
}): Promise<{ uri: string; postUrl: string }> {
  const { account, text, imageUrl, imageAltText } = params;

  const trimmedText = text.trim();
  const graphemeCount = countGraphemes(trimmedText);
  if (graphemeCount > BLUESKY_MAX_GRAPHEMES) {
    throw new Error(
      `Bluesky post is ${graphemeCount} characters (maximum allowed is ${BLUESKY_MAX_GRAPHEMES}). Please shorten the hook slightly.`
    );
  }

  const appPassword = decryptSecret(account.appPasswordEncrypted);
  const { session, pdsUrl } = await createBlueskySession({
    handle: account.handle,
    appPassword,
    pdsUrl: account.pdsUrl,
  });

  const blob = imageUrl
    ? await uploadImageToBluesky({
        pdsUrl,
        accessJwt: session.accessJwt,
        imageUrl,
      })
    : null;

  const facets = extractBlueskyFacets(trimmedText);

  const record: Record<string, unknown> = {
    $type: "app.bsky.feed.post",
    text: trimmedText,
    langs: ["en-US", "en"],
    createdAt: new Date().toISOString(),
  };

  if (facets.length > 0) {
    record.facets = facets;
  }

  if (blob) {
    record.embed = {
      $type: "app.bsky.embed.images",
      images: [
        {
          alt: (imageAltText || "Featured editorial graphic from Quant Post").slice(0, 300),
          image: blob,
          aspectRatio: { width: 16, height: 9 },
        },
      ],
    };
  }

  const createRes = await fetch(`${pdsUrl}/xrpc/com.atproto.repo.createRecord`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.accessJwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      repo: session.did,
      collection: "app.bsky.feed.post",
      record,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const createData = (await createRes.json().catch(() => ({}))) as {
    uri?: string;
    cid?: string;
    message?: string;
    error?: string;
  };

  if (!createRes.ok || !createData.uri) {
    throw new Error(
      createData.message ||
        createData.error ||
        "Failed to publish post to Bluesky."
    );
  }

  // Convert at://did/app.bsky.feed.post/<rkey> -> https://bsky.app/profile/<handle>/post/<rkey>
  const rkey = createData.uri.split("/").pop() ?? "";
  const postUrl = rkey
    ? `https://bsky.app/profile/${session.handle}/post/${rkey}`
    : `https://bsky.app/profile/${session.handle}`;

  return { uri: createData.uri, postUrl };
}
