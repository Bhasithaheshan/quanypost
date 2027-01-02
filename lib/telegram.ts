import { decryptSecret } from "./crypto";
import { getBlueskyTagsForArticle } from "./bluesky";
import type { ArticleRecord, SocialPostAngle, TelegramChannelStored } from "./types";
import { buildTrackedArticleUrl, getSocialAngleMeta } from "./utm";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const TELEGRAM_CAPTION_MAX = 1024;

export function normalizeTelegramChatId(raw: string): string {
  const trimmed = raw.trim();
  const linkMatch = trimmed.match(/^(?:https?:\/\/)?t\.me\/([A-Za-z0-9_]{3,})(?:\/.*)?$/i);
  if (linkMatch) {
    return `@${linkMatch[1]}`;
  }
  if (/^-?\d+$/.test(trimmed)) {
    return trimmed;
  }
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export interface TelegramVerifyResponse {
  chatId: string;
  channelTitle: string;
  channelUsername?: string;
  channelUrl?: string;
  botUsername: string;
}

export async function verifyTelegramChannel(params: {
  botToken: string;
  chatId: string;
}): Promise<TelegramVerifyResponse> {
  const token = params.botToken.trim();
  const normalizedChat = normalizeTelegramChatId(params.chatId);

  // 1. Validate bot token
  const meRes = await fetch(`${TELEGRAM_API_BASE}/bot${token}/getMe`, {
    signal: AbortSignal.timeout(10_000),
  });
  const meJson = (await meRes.json().catch(() => ({}))) as {
    ok?: boolean;
    description?: string;
    result?: { id?: number; username?: string };
  };

  if (!meRes.ok || !meJson.ok || !meJson.result?.id) {
    throw new Error(
      meJson.description ||
        "Invalid Telegram Bot Token. Double-check the token copied from @BotFather."
    );
  }

  const botId = meJson.result.id;
  const botUsername = meJson.result.username || "bot";

  // 2. Lookup target channel
  const chatRes = await fetch(
    `${TELEGRAM_API_BASE}/bot${token}/getChat?chat_id=${encodeURIComponent(
      normalizedChat
    )}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  const chatJson = (await chatRes.json().catch(() => ({}))) as {
    ok?: boolean;
    description?: string;
    result?: { id?: number; title?: string; username?: string; type?: string };
  };

  if (!chatRes.ok || !chatJson.ok || !chatJson.result?.id) {
    throw new Error(
      chatJson.description ||
        `Could not find Telegram channel "${normalizedChat}". Check the @username (or numeric -100... Chat ID) and ensure your bot is added as a channel administrator.`
    );
  }

  const chat = chatJson.result;
  const numericChatId = String(chat.id);
  const channelTitle = chat.title?.trim() || chat.username || numericChatId;

  // 3. Verify bot has admin + post permission in the channel
  const memberRes = await fetch(
    `${TELEGRAM_API_BASE}/bot${token}/getChatMember?chat_id=${encodeURIComponent(
      numericChatId
    )}&user_id=${botId}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  const memberJson = (await memberRes.json().catch(() => ({}))) as {
    ok?: boolean;
    description?: string;
    result?: { status?: string; can_post_messages?: boolean };
  };

  if (!memberRes.ok || !memberJson.ok || !memberJson.result) {
    throw new Error(
      `Add @${botUsername} as an Administrator in "${channelTitle}" with Post Messages enabled, then try again.`
    );
  }

  const status = memberJson.result.status;
  if (status !== "administrator" && status !== "creator") {
    throw new Error(
      `Bot @${botUsername} is not an Administrator in "${channelTitle}" yet. Open Channel Settings → Administrators → Add @${botUsername} with Post Messages permission.`
    );
  }

  if (chat.type === "channel" && memberJson.result.can_post_messages === false) {
    throw new Error(
      `Bot @${botUsername} lacks the "Post Messages" permission in "${channelTitle}". Enable Post Messages in Channel Administrators and try again.`
    );
  }

  return {
    chatId: numericChatId,
    channelTitle,
    channelUsername: chat.username,
    channelUrl: chat.username ? `https://t.me/${chat.username}` : undefined,
    botUsername,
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

export function buildFallbackTelegramText(
  article: ArticleRecord,
  options?: { angle?: SocialPostAngle; includeUtm?: boolean }
): string {
  const category = article.newsCategory ?? article.contentType;
  const isTool = !category || category === "ai-tools";
  const url = buildTrackedArticleUrl(article.bloggerUrl, {
    platform: "telegram",
    angle: options?.angle,
    slug: article.seo.urlSlug,
    category,
    includeUtm: options?.includeUtm ?? true,
  });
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
      ? `${isTool ? "Read the full guide & tutorial" : "Read the full report on Quant Post"}:\n${url}`
      : "",
    tags,
  ].filter(Boolean);

  return parts.join("\n\n").trim().slice(0, TELEGRAM_CAPTION_MAX);
}

export async function publishPostToTelegramChannel(params: {
  channel: TelegramChannelStored;
  text: string;
  imageUrl?: string;
  linkUrl?: string;
}): Promise<{ messageId: string; postUrl: string }> {
  const { channel, text, imageUrl, linkUrl } = params;
  const trimmedText = text.trim();
  const token = decryptSecret(channel.botTokenEncrypted);
  const replyMarkup =
    linkUrl && /^https?:\/\//i.test(linkUrl)
      ? {
          inline_keyboard: [[{ text: "Read Full Article", url: linkUrl }]],
        }
      : undefined;

  let msgResult: { message_id?: number } | undefined;

  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    const caption = trimmedText.slice(0, TELEGRAM_CAPTION_MAX);
    const optimizedUrl = getCloudinaryOptimizedImageUrl(imageUrl);

    // Primary attempt: let Telegram fetch Cloudinary image directly by HTTPS URL
    const photoRes = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendPhoto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: channel.chatId,
        photo: optimizedUrl,
        caption,
        reply_markup: replyMarkup,
      }),
      signal: AbortSignal.timeout(18_000),
    });

    const photoJson = (await photoRes.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };

    if (photoRes.ok && photoJson.ok && photoJson.result?.message_id) {
      msgResult = photoJson.result;
    } else {
      // Fallback: download image bytes and upload via multipart/form-data
      const imgRes = await fetch(optimizedUrl, {
        signal: AbortSignal.timeout(12_000),
      });
      if (!imgRes.ok) {
        throw new Error(
          photoJson.description ||
            "Failed to send photo to Telegram channel."
        );
      }

      const contentType = imgRes.headers.get("content-type") || "image/jpeg";
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const form = new FormData();
      form.append("chat_id", channel.chatId);
      form.append(
        "photo",
        new Blob([new Uint8Array(buf)], { type: contentType }),
        "quantpost-cover.jpg"
      );
      form.append("caption", caption);
      if (replyMarkup) {
        form.append("reply_markup", JSON.stringify(replyMarkup));
      }

      const uploadRes = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendPhoto`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20_000),
      });
      const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      };

      if (!uploadRes.ok || !uploadJson.ok || !uploadJson.result?.message_id) {
        throw new Error(
          uploadJson.description ||
            photoJson.description ||
            "Failed to publish post with image to Telegram channel."
        );
      }
      msgResult = uploadJson.result;
    }
  } else {
    const msgRes = await fetch(`${TELEGRAM_API_BASE}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: channel.chatId,
        text: trimmedText,
        reply_markup: replyMarkup,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const msgJson = (await msgRes.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };

    if (!msgRes.ok || !msgJson.ok || !msgJson.result?.message_id) {
      throw new Error(
        msgJson.description || "Failed to publish message to Telegram channel."
      );
    }
    msgResult = msgJson.result;
  }

  const messageId = String(msgResult.message_id);
  const postUrl = channel.channelUsername
    ? `https://t.me/${channel.channelUsername}/${messageId}`
    : channel.channelUrl || "";

  return { messageId, postUrl };
}
