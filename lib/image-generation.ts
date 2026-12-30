import {
  buildCloudflareImagePrompt,
  generateCloudflareFeaturedImage,
  getAllCloudflareCredentials,
} from "./cloudflare-ai";
import {
  generateFeaturedImage as generateGeminiFeaturedImage,
  getGeminiApiKeysAsync,
  type GeneratedImageResult,
} from "./gemini";
import type { NewsCategory } from "./types";

export interface CombinedFeaturedImageResult extends GeneratedImageResult {
  provider: "cloudflare" | "gemini" | "pollinations";
  model?: string;
}

function truncatePromptForUrl(prompt: string, maxChars = 420): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > 120 ? slice.slice(0, lastSpace) : slice).trim();
}

async function generatePollinationsFeaturedImage(params: {
  toolName: string;
  imagePrompt: string;
  customPrompt?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  timeoutMs?: number;
}): Promise<CombinedFeaturedImageResult> {
  const fullPrompt = buildCloudflareImagePrompt(params);
  const shortPrompt = truncatePromptForUrl(fullPrompt, 420);
  const seed = Math.floor(Math.random() * 1_000_000_000) + 1;
  const models = ["flux", "turbo"];
  const deadlineMs = Date.now() + Math.max(8_000, params.timeoutMs ?? 16_000);
  let lastError = "Pollinations free image generation failed.";

  for (const model of models) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs < 3_000) break;

    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(
      shortPrompt
    )}?width=1280&height=720&nologo=true&enhance=false&model=${model}&seed=${seed}`;

    try {
      const res = await fetch(url, {
        method: "GET",
        signal: AbortSignal.timeout(Math.min(14_000, remainingMs)),
      });

      if (!res.ok) {
        lastError = `Pollinations (${model}) returned HTTP ${res.status}.`;
        continue;
      }

      const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
      if (!contentType.startsWith("image/")) {
        lastError = `Pollinations (${model}) returned unexpected content type (${contentType || "unknown"}).`;
        continue;
      }

      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.byteLength < 8_000) {
        lastError = `Pollinations (${model}) returned an incomplete image (${buffer.byteLength} bytes).`;
        continue;
      }

      return {
        buffer,
        mimeType: contentType.split(";")[0] || "image/jpeg",
        provider: "pollinations",
        model,
      };
    } catch (err) {
      lastError = `Pollinations (${model}) request failed: ${
        err instanceof Error ? err.message : String(err)
      }`;
    }
  }

  throw new Error(lastError);
}

/**
 * Unified Featured Image Generator:
 * 1. Cloudflare Workers AI (free 10,000 neurons/day per account, rotating across up to 10+ accounts).
 * 2. Gemini Image Generation (if API keys have image generation quota).
 * 3. Pollinations.ai (free zero-key FLUX 1280x720 fallback when Cloudflare daily neurons & Gemini quota are exhausted).
 */
export async function generateEditorialFeaturedImage(params: {
  toolName: string;
  imagePrompt: string;
  customPrompt?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  timeoutMs?: number;
}): Promise<CombinedFeaturedImageResult> {
  const startMs = Date.now();
  const totalBudgetMs = Math.max(12_000, params.timeoutMs ?? 24_000);
  const errors: string[] = [];

  const cfCreds = await getAllCloudflareCredentials();
  if (cfCreds.length > 0) {
    try {
      const cfResult = await generateCloudflareFeaturedImage({
        ...params,
        timeoutMs: Math.min(18_000, totalBudgetMs),
      });
      return {
        buffer: cfResult.buffer,
        mimeType: cfResult.mimeType,
        provider: "cloudflare",
        model: cfResult.model,
      };
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  const geminiKeys = await getGeminiApiKeysAsync();
  const remainingBeforeGemini = totalBudgetMs - (Date.now() - startMs);
  if (geminiKeys.length > 0 && remainingBeforeGemini > 7_000) {
    try {
      const geminiResult = await generateGeminiFeaturedImage(params);
      return {
        ...geminiResult,
        provider: "gemini",
      };
    } catch (gemErr) {
      const gemMsg = gemErr instanceof Error ? gemErr.message : String(gemErr);
      errors.push(`Gemini fallback failed: ${gemMsg}`);
    }
  }

  // Always reserve at least 12s for the free zero-key Pollinations FLUX fallback
  try {
    const remainingForPollinations = Math.max(
      12_000,
      totalBudgetMs - (Date.now() - startMs)
    );
    return await generatePollinationsFeaturedImage({
      ...params,
      timeoutMs: remainingForPollinations,
    });
  } catch (pollErr) {
    const pollMsg = pollErr instanceof Error ? pollErr.message : String(pollErr);
    errors.push(pollMsg);
  }

  throw new Error(
    errors.join(" | ") ||
      "Featured image generation failed across all providers. Upload an image directly to Cloudinary or add another Cloudflare Workers AI account in API."
  );
}
