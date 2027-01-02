import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { countGraphemes, publishPostToBluesky } from "@/lib/bluesky";
import { publishPostToFacebookPage } from "@/lib/facebook";
import { generateSocialPostText } from "@/lib/gemini";
import { publishPostToMastodon } from "@/lib/mastodon";
import {
  getArticle,
  getBlueskyAccount,
  getFacebookPage,
  getMastodonAccount,
  getTelegramChannel,
  saveArticle,
} from "@/lib/storage";
import { publishPostToTelegramChannel } from "@/lib/telegram";
import type { ArticleRecord } from "@/lib/types";
import { buildTrackedArticleUrl, rewriteBlogUrlInSocialText } from "@/lib/utm";
import { broadcastSocialSchema } from "@/lib/validation";

export const maxDuration = 60;

type PlatformKey = "bluesky" | "facebook" | "mastodon" | "telegram";

export interface BroadcastPlatformResult {
  platform: PlatformKey;
  ok: boolean;
  postUrl?: string;
  error?: string;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const article = await getArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = broadcastSocialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid social broadcast payload." },
      { status: 400 }
    );
  }

  const uniquePlatforms = Array.from(new Set(parsed.data.platforms));
  const customTexts = parsed.data.texts;
  const angle = parsed.data.angle;
  const includeUtm = parsed.data.includeUtm ?? true;

  const [blueskyAccount, facebookPage, mastodonAccount, telegramChannel] =
    await Promise.all([
      uniquePlatforms.includes("bluesky") ? getBlueskyAccount() : Promise.resolve(null),
      uniquePlatforms.includes("facebook") ? getFacebookPage() : Promise.resolve(null),
      uniquePlatforms.includes("mastodon") ? getMastodonAccount() : Promise.resolve(null),
      uniquePlatforms.includes("telegram") ? getTelegramChannel() : Promise.resolve(null),
    ]);

  const blogUrl = article.bloggerUrl?.trim() || "";
  const category = article.newsCategory ?? article.contentType;
  const articleSlug = article.seo.urlSlug;

  async function resolveCaption(
    platform: PlatformKey,
    savedText?: string
  ): Promise<string> {
    const fitsPlatformLimit = (candidate: string) => {
      if (platform === "bluesky") return countGraphemes(candidate) <= 300;
      if (platform === "mastodon") return Array.from(candidate).length <= 500;
      return true;
    };

    const normalizeUrlInCandidate = (candidate: string) => {
      if (!blogUrl) return candidate;
      const targetUrl = buildTrackedArticleUrl(blogUrl, {
        platform,
        angle,
        slug: articleSlug,
        category,
        includeUtm,
      });
      return rewriteBlogUrlInSocialText(candidate, blogUrl, targetUrl);
    };

    const custom = customTexts?.[platform]?.trim();
    if (custom && (!blogUrl || custom.includes(blogUrl))) {
      const normalized = normalizeUrlInCandidate(custom);
      if (fitsPlatformLimit(normalized)) return normalized;
    }
    if (savedText && (!blogUrl || savedText.includes(blogUrl))) {
      const normalized = normalizeUrlInCandidate(savedText);
      if (fitsPlatformLimit(normalized)) return normalized;
    }

    const generated = await generateSocialPostText(article as ArticleRecord, platform, {
      angle,
      includeUtm,
    });
    if (platform === "bluesky" && countGraphemes(generated) > 300) {
      const { buildFallbackBlueskyText } = await import("@/lib/bluesky");
      return buildFallbackBlueskyText(article as ArticleRecord, telegramChannel?.channelUrl, {
        angle,
        includeUtm,
      });
    }
    if (platform === "mastodon" && Array.from(generated).length > 500) {
      return Array.from(generated).slice(0, 499).join("").trimEnd() + "…";
    }
    return generated;
  }

  const tasks = uniquePlatforms.map(async (platform): Promise<{
    platform: PlatformKey;
    ok: boolean;
    patch?: Partial<ArticleRecord>;
    postUrl?: string;
    error?: string;
  }> => {
    try {
      const now = new Date().toISOString();

      if (platform === "bluesky") {
        if (!blueskyAccount) {
          return { platform, ok: false, error: "Bluesky account is not connected." };
        }
        const text = await resolveCaption("bluesky", article.blueskyPostText);
        const res = await publishPostToBluesky({
          account: blueskyAccount,
          text,
          imageUrl: article.featuredImageUrl,
          imageAltText: article.seo.imageAltText,
        });
        return {
          platform,
          ok: true,
          postUrl: res.postUrl,
          patch: {
            blueskyPostText: text,
            blueskyPostUri: res.uri,
            blueskyPostUrl: res.postUrl,
            blueskyPostedAt: now,
          },
        };
      }

      if (platform === "facebook") {
        if (!facebookPage) {
          return { platform, ok: false, error: "Facebook Page is not connected." };
        }
        const text = await resolveCaption("facebook", article.facebookPostText);
        const trackedLinkUrl = buildTrackedArticleUrl(article.bloggerUrl, {
          platform: "facebook",
          angle,
          slug: article.seo.urlSlug,
          category,
          includeUtm,
        });
        const res = await publishPostToFacebookPage({
          page: facebookPage,
          text,
          imageUrl: article.featuredImageUrl,
          linkUrl: trackedLinkUrl || article.bloggerUrl,
        });
        return {
          platform,
          ok: true,
          postUrl: res.postUrl,
          patch: {
            facebookPostText: text,
            facebookPostId: res.id,
            facebookPostUrl: res.postUrl,
            facebookPostedAt: now,
          },
        };
      }

      if (platform === "mastodon") {
        if (!mastodonAccount) {
          return { platform, ok: false, error: "Mastodon account is not connected." };
        }
        const text = await resolveCaption("mastodon", article.mastodonPostText);
        const res = await publishPostToMastodon({
          account: mastodonAccount,
          text,
          imageUrl: article.featuredImageUrl,
          imageAltText: article.seo.imageAltText,
        });
        return {
          platform,
          ok: true,
          postUrl: res.postUrl,
          patch: {
            mastodonPostText: text,
            mastodonPostId: res.id,
            mastodonPostUrl: res.postUrl,
            mastodonPostedAt: now,
          },
        };
      }

      // telegram
      if (!telegramChannel) {
        return { platform, ok: false, error: "Telegram channel is not connected." };
      }
      const text = await resolveCaption("telegram", article.telegramPostText);
      const trackedTelegramUrl = buildTrackedArticleUrl(article.bloggerUrl, {
        platform: "telegram",
        angle,
        slug: article.seo.urlSlug,
        category,
        includeUtm,
      });
      const res = await publishPostToTelegramChannel({
        channel: telegramChannel,
        text,
        imageUrl: article.featuredImageUrl,
        linkUrl: trackedTelegramUrl || article.bloggerUrl,
      });
      return {
        platform,
        ok: true,
        postUrl: res.postUrl,
        patch: {
          telegramPostText: text,
          telegramMessageId: res.messageId,
          telegramPostUrl: res.postUrl,
          telegramPostedAt: now,
        },
      };
    } catch (err) {
      return {
        platform,
        ok: false,
        error: err instanceof Error ? err.message : `Failed to publish to ${platform}.`,
      };
    }
  });

  const settled = await Promise.all(tasks);
  const mergedPatch: Partial<ArticleRecord> = {};
  let hasUpdates = false;

  for (const item of settled) {
    if (item.ok && item.patch) {
      Object.assign(mergedPatch, item.patch);
      hasUpdates = true;
    }
  }

  let updatedArticle = article;
  if (hasUpdates) {
    updatedArticle = await saveArticle({
      ...article,
      ...mergedPatch,
      updatedAt: new Date().toISOString(),
    });
  }

  const results: BroadcastPlatformResult[] = settled.map((item) => ({
    platform: item.platform,
    ok: item.ok,
    postUrl: item.postUrl,
    error: item.error,
  }));

  return NextResponse.json({
    article: updatedArticle,
    results,
  });
}
