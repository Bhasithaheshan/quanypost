const YOUTUBE_VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts a validated 11-character YouTube Video ID from standard watch,
 * youtu.be, shorts, embed, or live URLs. Returns null if invalid.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const hostname = parsed.hostname.replace(/^www\./i, "").toLowerCase();

  if (hostname === "youtu.be") {
    const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_VIDEO_ID_PATTERN.test(id) ? id : null;
  }

  const allowedHosts = new Set([
    "youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtube-nocookie.com",
  ]);

  if (!allowedHosts.has(hostname)) {
    return null;
  }

  const vParam = parsed.searchParams.get("v");
  if (vParam && YOUTUBE_VIDEO_ID_PATTERN.test(vParam)) {
    return vParam;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (
    segments.length >= 2 &&
    ["embed", "shorts", "live", "v"].includes(segments[0].toLowerCase())
  ) {
    const candidate = segments[1];
    return YOUTUBE_VIDEO_ID_PATTERN.test(candidate) ? candidate : null;
  }

  return null;
}

/**
 * Canonical watch URL for a verified YouTube video ID.
 */
export function buildCanonicalYouTubeUrl(videoId: string): string {
  if (!YOUTUBE_VIDEO_ID_PATTERN.test(videoId)) {
    throw new Error("Invalid YouTube video ID.");
  }
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/**
 * Responsive 16:9 Blogger-compatible iframe embed for the user's exact YouTube video.
 */
export function buildResponsiveYouTubeEmbed(
  videoId: string,
  toolName: string
): string {
  if (!YOUTUBE_VIDEO_ID_PATTERN.test(videoId)) {
    throw new Error("Invalid YouTube video ID.");
  }

  const safeTitle = `${toolName} Video Tutorial`
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return [
    '<div class="ai-beyond-video-wrapper" style="position:relative;width:100%;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px;margin:20px 0;background-color:#0f172a;box-shadow:0 4px 20px rgba(15,23,42,0.08);">',
    `  <iframe src="https://www.youtube.com/embed/${videoId}?rel=0" title="${safeTitle}" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe>`,
    "</div>",
  ].join("\n");
}
