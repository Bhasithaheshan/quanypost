import {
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
  provider: "cloudflare" | "gemini";
  model?: string;
}

/**
 * Unified Featured Image Generator:
 * 1. Uses Cloudflare Workers AI (free 10,000 neurons/day per account, rotating across up to 10+ saved accounts)
 *    whenever Cloudflare Workers AI credentials are configured.
 * 2. Falls back to Gemini Image Generation if Cloudflare isn't configured (or if all Cloudflare accounts fail
 *    and Gemini image generation has quota available).
 */
export async function generateEditorialFeaturedImage(params: {
  toolName: string;
  imagePrompt: string;
  customPrompt?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  timeoutMs?: number;
}): Promise<CombinedFeaturedImageResult> {
  const cfCreds = await getAllCloudflareCredentials();
  let cfError: Error | null = null;

  if (cfCreds.length > 0) {
    try {
      const cfResult = await generateCloudflareFeaturedImage(params);
      return {
        buffer: cfResult.buffer,
        mimeType: cfResult.mimeType,
        provider: "cloudflare",
        model: cfResult.model,
      };
    } catch (err) {
      cfError = err instanceof Error ? err : new Error(String(err));
    }
  }

  const geminiKeys = await getGeminiApiKeysAsync();
  if (geminiKeys.length > 0) {
    try {
      const geminiResult = await generateGeminiFeaturedImage(params);
      return {
        ...geminiResult,
        provider: "gemini",
      };
    } catch (gemErr) {
      if (cfError) {
        const gemMsg = gemErr instanceof Error ? gemErr.message : String(gemErr);
        throw new Error(`${cfError.message} | Gemini fallback also failed: ${gemMsg}`);
      }
      throw gemErr;
    }
  }

  if (cfError) {
    throw cfError;
  }

  throw new Error(
    "No image generation API configured. Add a Cloudflare Workers AI Account ID & Token (recommended free tier) or a Gemini API key in the API menu."
  );
}
