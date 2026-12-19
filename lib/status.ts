import { isAuthConfigured } from "./auth";
import { isBloggerEnvConfigured, verifyBloggerConnection } from "./blogger";
import { isCloudinaryConfigured } from "./cloudinary";
import { getGeminiKeyCount } from "./gemini";
import { getBlueskyAccount, getStorageInfo } from "./storage";
import type { SystemStatus } from "./types";

export async function getSystemStatus(
  authenticated: boolean
): Promise<SystemStatus> {
  const [storage, blueskyAccount] = await Promise.all([
    Promise.resolve(getStorageInfo()),
    getBlueskyAccount(),
  ]);
  const geminiKeyCount = getGeminiKeyCount();
  const bloggerConfigured = isBloggerEnvConfigured();
  const bloggerStatus = bloggerConfigured
    ? await verifyBloggerConnection()
    : { connected: false, error: "Blogger API env vars not configured yet." };

  return {
    authenticated,
    authConfigured: isAuthConfigured(),
    geminiConfigured: geminiKeyCount > 0,
    geminiKeyCount,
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
