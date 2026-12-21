import { isAuthConfigured } from "./auth";
import { isBloggerEnvConfigured, verifyBloggerConnection } from "./blogger";
import { getAllCloudflareCredentials } from "./cloudflare-ai";
import { isCloudinaryConfigured } from "./cloudinary";
import { getGeminiKeyCountAsync } from "./gemini";
import { getBlueskyAccount, getStorageInfo } from "./storage";
import type { SystemStatus } from "./types";

export async function getSystemStatus(
  authenticated: boolean
): Promise<SystemStatus> {
  const [storage, blueskyAccount, geminiKeyCount, cloudflareCreds] =
    await Promise.all([
      Promise.resolve(getStorageInfo()),
      getBlueskyAccount(),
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
    storageBackend: storage.backend,
    storageWarning: storage.warning,
  };
}
