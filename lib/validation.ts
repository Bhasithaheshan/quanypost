import { z } from "zod";
import type { ArticleContentType } from "./types";
import { extractYouTubeVideoId } from "./youtube";

export const MANDATORY_BLOGGER_LABEL = "AI Tools";
export const MANDATORY_NEWS_LABEL = "AI news";

export function getMandatoryLabelForType(
  contentType?: ArticleContentType
): string {
  return contentType === "ai-news"
    ? MANDATORY_NEWS_LABEL
    : MANDATORY_BLOGGER_LABEL;
}

export const generateArticleSchema = z.object({
  toolName: z
    .string()
    .trim()
    .min(2, "Please enter an AI tool name (at least 2 characters).")
    .max(120, "AI tool name must be 120 characters or fewer."),
  youtubeUrl: z
    .string()
    .trim()
    .url("Please enter a valid YouTube URL (starting with https://).")
    .refine((val) => extractYouTubeVideoId(val) !== null, {
      message:
        "Please enter a valid YouTube video URL (youtube.com/watch?v=..., youtu.be/..., or youtube.com/shorts/...).",
    }),
  additionalInstructions: z
    .string()
    .trim()
    .max(2000, "Additional instructions must be 2,000 characters or fewer.")
    .optional()
    .default(""),
  allowDuplicate: z.boolean().optional().default(false),
});

export const generateNewsSchema = z.object({
  headline: z
    .string()
    .trim()
    .min(5, "Please enter the AI news headline or topic (at least 5 characters).")
    .max(220, "Headline must be 220 characters or fewer."),
  sourceUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || /^https?:\/\/.+/i.test(val),
      "Source URL must start with http:// or https://"
    )
    .optional()
    .default(""),
  sourceName: z.string().trim().max(120).optional().default(""),
  sourceSummary: z.string().trim().max(1000).optional().default(""),
  newsDate: z.string().trim().max(80).optional().default(""),
  youtubeUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || extractYouTubeVideoId(val) !== null,
      "Please enter a valid YouTube video URL or leave it blank."
    )
    .optional()
    .default(""),
  additionalInstructions: z
    .string()
    .trim()
    .max(2000, "Additional instructions must be 2,000 characters or fewer.")
    .optional()
    .default(""),
  allowDuplicate: z.boolean().optional().default(false),
});

export const discoverNewsSchema = z.object({
  focusQuery: z.string().trim().max(120).optional().default(""),
});

export const regenerateArticleSchema = z.object({
  additionalInstructions: z
    .string()
    .trim()
    .max(2000, "Additional instructions must be 2,000 characters or fewer.")
    .optional(),
});

export const regenerateImageSchema = z.object({
  customPrompt: z
    .string()
    .trim()
    .max(1000, "Custom image guidance must be 1,000 characters or fewer.")
    .optional(),
});

export const updateArticleSchema = z.object({
  seoTitle: z
    .string()
    .trim()
    .min(5, "Article title must be at least 5 characters.")
    .max(180, "Article title must be 180 characters or fewer."),
  metaDescription: z
    .string()
    .trim()
    .min(20, "Meta description must be at least 20 characters.")
    .max(320, "Meta description must be 320 characters or fewer."),
  urlSlug: z
    .string()
    .trim()
    .min(3, "URL slug must be at least 3 characters.")
    .max(140)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "URL slug may only contain lowercase letters, numbers, and hyphens."
    ),
  primaryKeyword: z.string().trim().min(2).max(120),
  secondaryKeywords: z.array(z.string().trim().min(1).max(80)).max(20),
  labels: z.array(z.string().trim().min(1).max(60)).max(10),
  featuredImageUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || /^https:\/\/.+/i.test(val),
      "Featured image URL must start with https://"
    )
    .optional(),
  imageAltText: z.string().trim().min(4).max(200),
  bodyHtml: z
    .string()
    .trim()
    .min(50, "Article content is too short."),
});

export const publishArticleSchema = z.object({
  mode: z.enum(["publish", "draft"]).default("publish"),
});

export const connectBlueskySchema = z.object({
  handle: z
    .string()
    .trim()
    .min(3, "Enter your Bluesky handle (e.g. yourname.bsky.social).")
    .max(120),
  appPassword: z
    .string()
    .trim()
    .min(4, "Enter your Bluesky App Password.")
    .max(120),
  pdsUrl: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || /^https:\/\/.+/i.test(val),
      "PDS URL must start with https://"
    )
    .optional()
    .default("https://bsky.social"),
});

export const postBlueskySchema = z.object({
  text: z
    .string()
    .trim()
    .min(10, "Bluesky post text must be at least 10 characters.")
    .max(1000),
});

export const addGeminiApiKeySchema = z.object({
  provider: z.literal("gemini"),
  label: z.string().trim().max(50, "Label must be 50 characters or less.").optional(),
  apiKey: z
    .string()
    .trim()
    .min(16, "Enter a valid Google Gemini API key.")
    .max(256)
    .refine((val) => !/\s/.test(val), "API key cannot contain spaces."),
});

export const addCloudflareCredentialSchema = z.object({
  provider: z.literal("cloudflare"),
  label: z.string().trim().max(50, "Label must be 50 characters or less.").optional(),
  accountId: z
    .string()
    .trim()
    .min(16, "Enter a valid Cloudflare Account ID.")
    .max(80)
    .refine(
      (val) => /^[a-z0-9-]+$/i.test(val),
      "Cloudflare Account ID must contain only letters and numbers."
    ),
  apiToken: z
    .string()
    .trim()
    .min(16, "Enter a valid Cloudflare Workers AI API token.")
    .max(256)
    .refine((val) => !/\s/.test(val), "API token cannot contain spaces."),
  model: z
    .string()
    .trim()
    .max(120)
    .optional(),
});

export const addApiCredentialSchema = z.discriminatedUnion("provider", [
  addGeminiApiKeySchema,
  addCloudflareCredentialSchema,
]);

export const apiCredentialActionSchema = z.object({
  provider: z.enum(["gemini", "cloudflare"]),
  id: z.string().trim().min(1, "Credential ID is required.").max(120),
});

export function maskSecret(value: string, prefixLen = 6, suffixLen = 4): string {
  const trimmed = value.trim();
  if (trimmed.length <= prefixLen + suffixLen + 2) {
    return `${trimmed.slice(0, 3)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, prefixLen)}••••••${trimmed.slice(-suffixLen)}`;
}

/**
 * Ensures the mandatory primary label ("AI Tools" or "AI News") is always first,
 * deduplicates case-insensitively, and caps total labels to avoid over-tagging.
 */
export function normalizeBloggerLabels(
  labels: string[],
  mandatoryLabel: string = MANDATORY_BLOGGER_LABEL
): string[] {
  const seen = new Set<string>([mandatoryLabel.toLowerCase()]);
  const result: string[] = [mandatoryLabel];

  for (const raw of labels) {
    const cleaned = raw.trim().replace(/,/g, "");
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    result.push(cleaned);
    if (result.length >= 6) break;
  }

  return result;
}

export function slugify(input: string): string {
  const normalized = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized || `ai-article-${Date.now()}`;
}
