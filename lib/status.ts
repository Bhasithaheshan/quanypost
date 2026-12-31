import { isAuthConfigured } from "./auth";
import { isBloggerEnvConfigured, verifyBloggerConnection } from "./blogger";
import { getAllCloudflareCredentials } from "./cloudflare-ai";
import { isCloudinaryConfigured } from "./cloudinary";
import { getGeminiKeyCountAsync } from "./gemini";
import {
  getBlueskyAccount,
  getFacebookPage,
  getMastodonAccount,
  getStorageInfo,
  getTelegramChannel,
} from "./storage";
import type { SystemStatus } from "./types";

export async function getSystemStatus(
  authenticated: boolean
): Promise<SystemStatus> {
  const [
    storage,
    blueskyAccount,
    mastodonAccount,
    facebookPage,
    telegramChannel,
    geminiKeyCount,
    cloudflareCreds,
  ] = await Promise.all([
    Promise.resolve(getStorageInfo()),
    getBlueskyAccount(),
    getMastodonAccount(),
    getFacebookPage(),
    getTelegramChannel(),
    getGeminiKeyCountAsync(),
    getAllCloudflareCredentials(),
  ]);
  const cloudflareAccountCount = cloudflareCreds.length;
  const bloggerConfigured = isBloggerEnvConfigured();
  const bloggerStatus = bloggerConfigured
    ? await verifyBloggerConnection()
    : { connected: false, error: "Blogger API env vars not configured yet." };

  return {
    authenticated,
    authConfigured: isAuthConfigured(),
    geminiConfigured: geminiKeyCount > 0,
    geminiKeyCount,
    cloudflareConfigured: cloudflareAccountCount > 0,
    cloudflareAccountCount,
    cloudinaryConfigured: isCloudinaryConfigured(),
    bloggerConfigured,
    bloggerConnected: bloggerStatus.connected,
    bloggerBlogName: bloggerStatus.blogName,
    bloggerBlogUrl: bloggerStatus.blogUrl,
    bloggerConnectionError: bloggerStatus.error,
    blueskyConnected: Boolean(blueskyAccount),
    blueskyHandle: blueskyAccount?.handle,
    mastodonConnected: Boolean(mastodonAccount),
    mastodonHandle: mastodonAccount
      ? `@${mastodonAccount.username}`
      : undefined,
    facebookConnected: Boolean(facebookPage),
    facebookPageName: facebookPage?.pageName,
    telegramConnected: Boolean(telegramChannel),
    telegramChannelName: telegramChannel
      ? telegramChannel.channelUsername
        ? `@${telegramChannel.channelUsername}`
        : telegramChannel.channelTitle
      : undefined,
    storageBackend: storage.backend,
    storageWarning: storage.warning,
  };
}
