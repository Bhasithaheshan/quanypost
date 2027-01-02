import { google } from "googleapis";
import {
  clearOAuthRefreshToken,
  getStoredOAuthRefreshToken,
  saveOAuthRefreshToken,
} from "./storage";
import { normalizeBloggerLabels } from "./validation";

const BLOGGER_SCOPE = "https://www.googleapis.com/auth/blogger";

export function isBloggerInvalidGrantError(err: unknown): boolean {
  if (!err) return false;
  const parts: string[] = [];
  if (err instanceof Error) parts.push(err.message);
  if (typeof err === "object" && err !== null) {
    const rec = err as Record<string, unknown>;
    if (typeof rec.code === "string") parts.push(rec.code);
    const resp = rec.response as Record<string, unknown> | undefined;
    if (resp?.data && typeof resp.data === "object") {
      const data = resp.data as Record<string, unknown>;
      if (typeof data.error === "string") parts.push(data.error);
      if (typeof data.error_description === "string") parts.push(data.error_description);
    }
  }
  parts.push(String(err));
  return parts.some((p) => p.toLowerCase().includes("invalid_grant"));
}

export function formatBloggerError(err: unknown): string {
  if (isBloggerInvalidGrantError(err)) {
    return "Blogger OAuth authorization expired (Google 'Testing' apps expire refresh tokens every 7 days). Click 'Reconnect Blogger' to sign in again — and switch your Google Cloud OAuth Consent Screen to 'In production' to prevent 7-day expiry.";
  }
  return err instanceof Error ? err.message : "Failed to communicate with Blogger API.";
}

function getGoogleOAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const blogId = process.env.BLOGGER_BLOG_ID?.trim() ?? "";
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() ?? "";
  return { clientId, clientSecret, blogId, redirectUri };
}

export function isBloggerEnvConfigured(): boolean {
  const { clientId, clientSecret, blogId } = getGoogleOAuthConfig();
  return Boolean(clientId && clientSecret && blogId);
}

export function createOAuthClient(explicitRedirectUri?: string) {
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();
  if (!clientId || !clientSecret) {
    throw new Error(
      "Google OAuth credentials are missing. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET."
    );
  }
  const resolvedRedirect = explicitRedirectUri || redirectUri || undefined;
  return new google.auth.OAuth2(clientId, clientSecret, resolvedRedirect);
}

export function buildGoogleAuthUrl(redirectUri: string, state: string): string {
  const oauth2Client = createOAuthClient(redirectUri);
  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [BLOGGER_SCOPE],
    state,
  });
}

export async function exchangeGoogleAuthCode(
  code: string,
  redirectUri: string
): Promise<{ refreshToken: string; hasRefreshToken: boolean }> {
  const oauth2Client = createOAuthClient(redirectUri);
  const { tokens } = await oauth2Client.getToken(code);

  const refreshToken = tokens.refresh_token?.trim() ?? "";
  if (refreshToken) {
    await saveOAuthRefreshToken(refreshToken);
    return { refreshToken, hasRefreshToken: true };
  }

  const existing = await getStoredOAuthRefreshToken();
  if (existing) {
    return { refreshToken: existing, hasRefreshToken: true };
  }

  return { refreshToken: "", hasRefreshToken: false };
}

async function getAuthenticatedBloggerClient() {
  const { blogId } = getGoogleOAuthConfig();
  if (!blogId) {
    throw new Error(
      "BLOGGER_BLOG_ID is not configured. Set the ID of your existing Quant Post Blogger blog."
    );
  }

  const refreshToken = await getStoredOAuthRefreshToken();
  if (!refreshToken) {
    throw new Error(
      "Blogger OAuth refresh token is missing. Click 'Connect Blogger' in the dashboard header or set GOOGLE_REFRESH_TOKEN."
    );
  }

  const oauth2Client = createOAuthClient();
  oauth2Client.setCredentials({ refresh_token: refreshToken });

  const blogger = google.blogger({ version: "v3", auth: oauth2Client });
  return { blogger, blogId };
}

export async function verifyBloggerConnection(): Promise<{
  connected: boolean;
  blogName?: string;
  blogUrl?: string;
  error?: string;
}> {
  if (!isBloggerEnvConfigured()) {
    return {
      connected: false,
      error: "Set BLOGGER_BLOG_ID, GOOGLE_CLIENT_ID, and GOOGLE_CLIENT_SECRET.",
    };
  }

  const refreshToken = await getStoredOAuthRefreshToken();
  if (!refreshToken) {
    return {
      connected: false,
      error: "Not authorized yet. Click 'Connect Blogger' to grant OAuth 2.0 access.",
    };
  }

  try {
    const { blogger, blogId } = await getAuthenticatedBloggerClient();
    const res = await blogger.blogs.get({ blogId });
    const rawName = res.data.name ?? "Quant Post";
    const blogName = rawName
      .replace(/&amp;/g, "&")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"');
    return {
      connected: true,
      blogName,
      blogUrl: res.data.url ?? undefined,
    };
  } catch (err) {
    if (isBloggerInvalidGrantError(err)) {
      await clearOAuthRefreshToken();
    }
    return {
      connected: false,
      error: formatBloggerError(err),
    };
  }
}

export interface PublishBloggerParams {
  title: string;
  content: string;
  labels: string[];
  mandatoryLabel?: string;
  requiredLabels?: string[];
  isDraft: boolean;
  existingPostId?: string;
  wasPreviouslyDraft?: boolean;
}

export interface PublishBloggerResult {
  postId: string;
  url: string;
  status: "published" | "blogger_draft";
}

export interface ExistingBloggerPostSummary {
  id: string;
  title: string;
  url: string;
  published: string;
  labels: string[];
}

/**
 * Read-only fetch of recent posts on the AI & Beyond blog so AI News discovery
 * never suggests stories that were already published (including AlphaPost.io posts).
 */
export async function listRecentBloggerPosts(
  maxResults = 40,
  statuses: Array<"live" | "draft" | "scheduled"> = ["live", "draft", "scheduled"]
): Promise<ExistingBloggerPostSummary[]> {
  try {
    const { blogger, blogId } = await getAuthenticatedBloggerClient();
    const res = await blogger.posts.list({
      blogId,
      maxResults,
      fetchBodies: false,
      fetchImages: false,
      status: statuses,
    });
    return (res.data.items ?? []).map((item) => ({
      id: item.id ?? "",
      title: item.title ?? "",
      url: item.url ?? "",
      published: item.published ?? "",
      labels: item.labels ?? [],
    }));
  } catch {
    return [];
  }
}

/**
 * Publishes or saves a draft post to the user's existing AI & Beyond Blogger blog
 * using Google Blogger API v3. Never creates a new blog and always attaches the
 * mandatory category label ("AI Tools" or "AI News").
 */
export async function publishPostToBlogger(
  params: PublishBloggerParams
): Promise<PublishBloggerResult> {
  try {
    const { blogger, blogId } = await getAuthenticatedBloggerClient();
    const normalizedLabels = normalizeBloggerLabels(
      params.labels,
      params.mandatoryLabel,
      params.requiredLabels ?? []
    );

    if (params.existingPostId) {
      const updated = await blogger.posts.update({
        blogId,
        postId: params.existingPostId,
        requestBody: {
          kind: "blogger#post",
          id: params.existingPostId,
          title: params.title,
          content: params.content,
          labels: normalizedLabels,
        },
      });

      let finalPost = updated.data;
      if (!params.isDraft && params.wasPreviouslyDraft) {
        const published = await blogger.posts.publish({
          blogId,
          postId: params.existingPostId,
        });
        finalPost = published.data;
      } else if (params.isDraft && !params.wasPreviouslyDraft) {
        const reverted = await blogger.posts.revert({
          blogId,
          postId: params.existingPostId,
        });
        finalPost = reverted.data;
      }

      return {
        postId: finalPost.id ?? params.existingPostId,
        url: finalPost.url ?? "",
        status: params.isDraft ? "blogger_draft" : "published",
      };
    }

    const inserted = await blogger.posts.insert({
      blogId,
      isDraft: params.isDraft,
      requestBody: {
        kind: "blogger#post",
        title: params.title,
        content: params.content,
        labels: normalizedLabels,
      },
    });

    if (!inserted.data.id) {
      throw new Error("Blogger API did not return a post ID after insert.");
    }

    return {
      postId: inserted.data.id,
      url: inserted.data.url ?? "",
      status: params.isDraft ? "blogger_draft" : "published",
    };
  } catch (err) {
    if (isBloggerInvalidGrantError(err)) {
      await clearOAuthRefreshToken();
    }
    throw new Error(formatBloggerError(err));
  }
}
