import type {
  ArticleContentType,
  NewsCategory,
  SocialPlatform,
  SocialPostAngle,
} from "./types";

export interface SocialAngleMeta {
  id: SocialPostAngle;
  label: string;
  shortHint: string;
  fallbackPrefix: string;
  promptDirective: string;
}

export const SOCIAL_POST_ANGLES: SocialAngleMeta[] = [
  {
    id: "breaking-alert",
    label: "Breaking Alert",
    shortHint: "Urgent headline + what just happened",
    fallbackPrefix: "🚨",
    promptDirective:
      "Angle: BREAKING ALERT — Lead with urgency and clarity on what just happened and why US/UK readers should care right now.",
  },
  {
    id: "key-takeaways",
    label: "Key Takeaways",
    shortHint: "Crisp facts & high-signal summary",
    fallbackPrefix: "📌",
    promptDirective:
      "Angle: KEY TAKEAWAYS — Summarize the sharpest facts, verified numbers, or practical takeaways clearly and concisely.",
  },
  {
    id: "investor-impact",
    label: "Impact & Analysis",
    shortHint: "Market, tech & real-world consequences",
    fallbackPrefix: "📊",
    promptDirective:
      "Angle: IMPACT & ANALYSIS — Focus on the broader market, industry, business, or US/UK consumer impact behind this development.",
  },
  {
    id: "discussion-hook",
    label: "Curiosity & Debate",
    shortHint: "Question or bold angle to spark replies",
    fallbackPrefix: "💬",
    promptDirective:
      "Angle: CURIOSITY & DEBATE — Open with an intriguing, non-clickbait editorial observation or question that invites thoughtful discussion and clicks.",
  },
];

export function getSocialAngleMeta(angle?: SocialPostAngle): SocialAngleMeta {
  return (
    SOCIAL_POST_ANGLES.find((item) => item.id === angle) ?? SOCIAL_POST_ANGLES[0]
  );
}

function buildCompactUtmCampaign(
  slug?: string,
  category?: ArticleContentType | NewsCategory,
  compact = false
): string {
  const prefix =
    category === "financial-news"
      ? "fin"
      : category === "usa-uk-news"
        ? "usuk"
        : category === "ai-tools"
          ? "tool"
          : "ai";
  if (compact) {
    return `qp-${prefix}`;
  }
  const cleanedSlug = (slug || "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 22)
    .replace(/-$/g, "");

  return cleanedSlug ? `qp-${prefix}-${cleanedSlug}` : `qp-${prefix}`;
}

function formatUtmContent(angle: SocialPostAngle, compact: boolean): string {
  if (!compact) return angle;
  switch (angle) {
    case "breaking-alert":
      return "alert";
    case "key-takeaways":
      return "takeaways";
    case "investor-impact":
      return "impact";
    case "discussion-hook":
      return "debate";
  }
}

export function buildTrackedArticleUrl(
  rawUrl?: string,
  options?: {
    platform: SocialPlatform;
    angle?: SocialPostAngle;
    slug?: string;
    category?: ArticleContentType | NewsCategory;
    includeUtm?: boolean;
  }
): string {
  const trimmed = rawUrl?.trim() || "";
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const includeUtm = options?.includeUtm ?? true;
    const isBlueskyCompact = options?.platform === "bluesky";

    parsed.searchParams.delete("utm_source");
    parsed.searchParams.delete("utm_medium");
    parsed.searchParams.delete("utm_campaign");
    parsed.searchParams.delete("utm_content");

    if (includeUtm && options?.platform) {
      parsed.searchParams.set("utm_source", options.platform);
      parsed.searchParams.set("utm_medium", "social");
      parsed.searchParams.set(
        "utm_campaign",
        buildCompactUtmCampaign(options.slug, options.category, isBlueskyCompact)
      );
      if (options.angle) {
        parsed.searchParams.set(
          "utm_content",
          formatUtmContent(options.angle, isBlueskyCompact)
        );
      }
    }

    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Replaces any version of `rawBlogUrl` (with or without query parameters) inside
 * an existing social caption with `targetUrl` cleanly without regenerating text.
 */
export function rewriteBlogUrlInSocialText(
  text: string,
  rawBlogUrl: string | undefined,
  targetUrl: string
): string {
  if (!text || !rawBlogUrl || !targetUrl) return text;

  try {
    const base = new URL(rawBlogUrl);
    const escapedOriginPath = `${base.origin}${base.pathname}`.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    const regex = new RegExp(`${escapedOriginPath}(?:\\?[^\\s)\\]]*)?`, "g");
    if (regex.test(text)) {
      return text.replace(regex, targetUrl);
    }
  } catch {
    // Fallback string replace
  }

  return text.includes(rawBlogUrl) ? text.replaceAll(rawBlogUrl, targetUrl) : text;
}
