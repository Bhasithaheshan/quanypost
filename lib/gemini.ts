import { GoogleGenAI, Type } from "@google/genai";
import type { ArticleSEO, GroundingSource, NewsCategory } from "./types";
import {
  normalizeBloggerLabels,
  resolveBloggerLabelRequirements,
  slugify,
} from "./validation";
import { YOUTUBE_EMBED_PLACEHOLDER } from "./html-builder";
import { fetchSourceArticleContext } from "./news-discovery";
import {
  buildFallbackBlueskyText,
  countGraphemes,
  getBlueskyTagsForArticle,
} from "./bluesky";
import { buildFallbackFacebookText } from "./facebook";
import { buildFallbackMastodonText } from "./mastodon";
import { buildFallbackTelegramText } from "./telegram";
import type { ArticleRecord } from "./types";
import { decryptSecret } from "./crypto";
import { getTelegramChannel, listStoredGeminiKeys } from "./storage";

type GeminiCapability = "search" | "text" | "image";

// In-memory per-key+capability cooldown timestamps (epoch ms)
const keyCooldownUntil = new Map<string, number>();
// Remember last model that succeeded per capability to skip 404/slow fallbacks
const lastWorkingModel = new Map<GeminiCapability, string>();
// Remember models that returned 404/not-found/unsupported so we don't waste budget re-probing them
const unsupportedModelsUntil = new Map<string, number>();
// Cache discovered generateContent flash models from ListModels per key
const discoveredFlashModelsCache = new Map<
  string,
  { models: string[]; fetchedAt: number }
>();
let lastKnownGeminiKeyCount = 0;

/**
 * Collects Gemini API keys configured via environment variables:
 * 1. GEMINI_API_KEY
 * 2. GEMINI_API_KEYS (comma, semicolon, or newline separated)
 * 3. GEMINI_API_KEY_1, GEMINI_API_KEY_2, ... (sorted numerically)
 */
export function getEnvGeminiApiKeys(): string[] {
  const rawKeys: string[] = [];

  const primary = process.env.GEMINI_API_KEY?.trim();
  if (primary) {
    rawKeys.push(primary);
  }

  const multi = process.env.GEMINI_API_KEYS?.trim();
  if (multi) {
    for (const part of multi.split(/[\s,;]+/)) {
      const cleaned = part.trim();
      if (cleaned) rawKeys.push(cleaned);
    }
  }

  const numberedEntries = Object.keys(process.env)
    .map((envName) => {
      const match = envName.match(/^GEMINI_API_KEY_(\d+)$/);
      if (!match) return null;
      return { index: Number(match[1]), value: process.env[envName]?.trim() ?? "" };
    })
    .filter((item): item is { index: number; value: string } =>
      Boolean(item && item.value)
    )
    .sort((a, b) => a.index - b.index);

  for (const entry of numberedEntries) {
    rawKeys.push(entry.value);
  }

  const seen = new Set<string>();
  const uniqueKeys: string[] = [];
  for (const key of rawKeys) {
    if (!key || key.startsWith("your-")) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueKeys.push(key);
  }

  return uniqueKeys;
}

/**
 * Returns all Gemini API keys (Dashboard-saved keys + Environment variables), deduplicated.
 */
export async function getGeminiApiKeysAsync(): Promise<string[]> {
  const stored = await listStoredGeminiKeys();
  const dashboardKeys: string[] = [];

  for (const item of stored) {
    try {
      const plain = decryptSecret(item.encryptedKey).trim();
      if (plain && !plain.startsWith("your-")) {
        dashboardKeys.push(plain);
      }
    } catch {
      // Skip corrupted or mismatched-secret entries
    }
  }

  const combined = [...dashboardKeys, ...getEnvGeminiApiKeys()];
  const seen = new Set<string>();
  const uniqueKeys: string[] = [];
  for (const key of combined) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueKeys.push(key);
  }

  lastKnownGeminiKeyCount = uniqueKeys.length;
  return uniqueKeys;
}

export function getGeminiApiKeys(): string[] {
  return getEnvGeminiApiKeys();
}

export function getGeminiKeyCount(): number {
  return Math.max(lastKnownGeminiKeyCount, getEnvGeminiApiKeys().length);
}

export async function getGeminiKeyCountAsync(): Promise<number> {
  const keys = await getGeminiApiKeysAsync();
  return keys.length;
}

export function clearGeminiCooldowns(): void {
  keyCooldownUntil.clear();
}

async function getOrderedKeys(capability: GeminiCapability): Promise<string[]> {
  const keys = await getGeminiApiKeysAsync();
  if (keys.length === 0) {
    throw new Error(
      "No Gemini API key configured. Add a Gemini API key in the API menu or set GEMINI_API_KEY in your environment variables."
    );
  }

  const now = Date.now();
  const active: string[] = [];
  const cooling: string[] = [];

  for (const key of keys) {
    const cooldownKey = `${capability}:${key}`;
    const until = keyCooldownUntil.get(cooldownKey) ?? 0;
    if (until > now) {
      cooling.push(key);
    } else {
      if (until > 0) keyCooldownUntil.delete(cooldownKey);
      active.push(key);
    }
  }

  // Try non-cooled keys first; only fall back to cooled keys if every key is cooling down
  return active.length > 0 ? [...active, ...cooling] : cooling;
}

/**
 * Verifies a Gemini API key by listing available models cleanly.
 */
export async function testGeminiApiKey(
  apiKey: string
): Promise<{ ok: boolean; message: string }> {
  const trimmed = apiKey.trim();
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(
      trimmed
    )}`,
    {
      method: "GET",
      signal: AbortSignal.timeout(12_000),
    }
  );

  if (res.ok) {
    return { ok: true, message: "Gemini API key is valid and active." };
  }

  const payload = (await res.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  const errMsg = payload?.error?.message || `HTTP ${res.status}`;
  return {
    ok: false,
    message: `Gemini API key check failed (${res.status}): ${errMsg}`,
  };
}

function markKeyCooldown(
  capability: GeminiCapability,
  key: string,
  err: unknown
): void {
  const raw = err instanceof Error ? err.message : String(err);
  let durationMs = 65_000; // Default 65s for standard RPM rate limits
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
    durationMs = 15 * 60_000; // 15 minutes for invalid/restricted key
  } else if (/limit:\s*0|Free Tier|per day/i.test(raw)) {
    durationMs = 10 * 60_000; // 10 minutes for daily / zero-quota limits
  }
  keyCooldownUntil.set(`${capability}:${key}`, Date.now() + durationMs);
}

function getTextModelCandidates(capability: GeminiCapability = "text"): string[] {
  const configured = process.env.GEMINI_TEXT_MODEL?.trim();
  const preferred = lastWorkingModel.get(capability);
  const now = Date.now();
  const candidates = [
    preferred,
    configured,
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite-preview",
    "gemini-2.0-flash",
  ].filter((m): m is string => Boolean(m));

  const deduped = [...new Set(candidates)];
  const active = deduped.filter((m) => (unsupportedModelsUntil.get(m) ?? 0) <= now);
  return active.length > 0 ? active : deduped;
}

function getImageModelCandidates(): string[] {
  const configured = process.env.GEMINI_IMAGE_MODEL?.trim();
  const preferred = lastWorkingModel.get("image");
  const candidates = [
    preferred,
    configured,
    "gemini-3.1-flash-image",
    "gemini-3.1-flash-lite-image",
    "gemini-nano-banana-3",
    "gemini-3.1-flash-image-preview",
    "gemini-2.5-flash-image",
  ].filter((m): m is string => Boolean(m));
  return [...new Set(candidates)];
}

function isKeyQuotaOrAuthError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    /429/.test(message) ||
    /RESOURCE_EXHAUSTED/i.test(message) ||
    /quota/i.test(message) ||
    /rate limit/i.test(message) ||
    /401/.test(message) ||
    /403/.test(message) ||
    /API_KEY_INVALID/i.test(message) ||
    /PERMISSION_DENIED/i.test(message)
  );
}

function isPermanentModelNotFoundError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    /not found/i.test(message) ||
    /\b404\b/.test(message) ||
    /not supported/i.test(message) ||
    /invalid model/i.test(message) ||
    /deprecated/i.test(message)
  );
}

function isModelUnavailableError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    isPermanentModelNotFoundError(err) ||
    /EMPTY_RESPONSE/i.test(message) ||
    /INVALID_JSON/i.test(message) ||
    /503/.test(message) ||
    /UNAVAILABLE/i.test(message) ||
    /high demand/i.test(message)
  );
}

function isTimeoutOrTransientError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    /\b504\b|DEADLINE_EXCEEDED|deadline\s*expired|timeout|timed out|abort|ECONNRESET|ETIMEDOUT|fetch failed|network/i.test(
      message
    )
  );
}

function parseArticleJsonResponse(
  response: Parameters<typeof extractResponseText>[0],
  model: string
): Record<string, unknown> {
  const rawText = extractResponseText(response);
  if (!rawText) {
    throw new Error(`EMPTY_RESPONSE from ${model}`);
  }
  try {
    return JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error(`INVALID_JSON from ${model}`);
    }
    try {
      return JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    } catch {
      throw new Error(`INVALID_JSON from ${model}`);
    }
  }
}

/**
 * Safely extracts text from a Gemini response across SDK text getter and candidate parts.
 */
function extractResponseText(response: {
  text?: string;
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
}): string {
  const direct = response.text?.trim();
  if (direct) return direct;

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const joined = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  return joined;
}

export function formatGeminiError(err: unknown, context: string): Error {
  const raw = err instanceof Error ? err.message : String(err);
  let extracted = raw;
  try {
    const jsonStart = raw.indexOf("{");
    if (jsonStart >= 0) {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed.error?.message) {
        extracted = parsed.error.message;
      }
    }
  } catch {
    // Keep raw message if not JSON
  }

  const keyCount = getGeminiKeyCount();
  const keyNote = keyCount > 1 ? ` (tried all ${keyCount} configured API keys)` : "";

  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    if (/limit:\s*0/i.test(raw) || /Free Tier/i.test(raw)) {
      return new Error(
        `${context}: Google AI Studio Free Tier has 0 quota for this model${keyNote}. Enable Pay-as-you-go billing on at least one key, add another billed key, or upload an image directly to Cloudinary.`
      );
    }
    return new Error(
      `${context}: Gemini API rate limit reached${keyNote}. Please wait a moment and retry.`
    );
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return new Error(
      `${context}: Gemini models are temporarily overloaded (503)${keyNote}. Please click Retry in a moment.`
    );
  }
  if (/504|DEADLINE_EXCEEDED|deadline\s*expired|timed out|abort/i.test(raw)) {
    return new Error(
      `${context}: Gemini took too long to respond (Deadline Exceeded)${keyNote}. Please click Retry Generation.`
    );
  }
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
    return new Error(
      `${context}: Gemini API key authentication failed${keyNote}. Verify your GEMINI_API_KEY / GEMINI_API_KEYS values.`
    );
  }
  return new Error(`${context}: ${extracted}`);
}

/**
 * Executes a Gemini operation across all configured API keys and model candidates.
 * - On 429/401/403 (key quota/auth limit), cools down the key and shifts immediately to the next key.
 * - On 503/404 (model overload/unavailable), falls back to the next model on the active key.
 * - If all keys hit 429 on the primary model, retries remaining fallback models across keys before failing.
 */
/**
 * Dynamically discovers active generateContent-capable Flash models from v1beta ListModels
 * when static candidates fail with 404/not-found.
 */
async function discoverFlashModelsForKey(key: string): Promise<string[]> {
  const cached = discoveredFlashModelsCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < 30 * 60_000) {
    return cached.models;
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(
        key
      )}`,
      { method: "GET", signal: AbortSignal.timeout(4_000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const found = (data.models ?? [])
      .filter(
        (m) =>
          m.name &&
          m.supportedGenerationMethods?.includes("generateContent") &&
          /gemini/i.test(m.name) &&
          /flash/i.test(m.name) &&
          !/image|tts|audio|live|embedding/i.test(m.name)
      )
      .map((m) => m.name!.replace(/^models\//, ""))
      .slice(0, 6);

    discoveredFlashModelsCache.set(key, {
      models: found,
      fetchedAt: Date.now(),
    });
    return found;
  } catch {
    return [];
  }
}

function createGeminiClient(key: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: key,
    apiVersion: "v1beta",
    httpOptions: {
      apiVersion: "v1beta",
      // Keep server timeout generous so Google doesn't abort early with 504 DEADLINE_EXCEEDED;
      // local cancellation is handled cleanly per-call via AbortSignal.
      timeout: 45_000,
      // Disable 5-attempt SDK exponential sleep so key/model failover shifts immediately
      retryOptions: { attempts: 1 },
    },
  });
}

async function runWithKeyAndModelFallback<T>(
  capability: GeminiCapability,
  models: string[],
  runner: (ai: GoogleGenAI, model: string, abortSignal: AbortSignal) => Promise<T>,
  budgetMs: number = 24_000,
  perCallTimeoutMs: number = 14_000
): Promise<T> {
  const keys = await getOrderedKeys(capability);
  const deadlineMs = Date.now() + budgetMs;
  let lastError: unknown;

  // Pass 1: Shift keys immediately on key/quota errors, fallback models on model/timeout errors
  for (const key of keys) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 1_500) break;

    const ai = createGeminiClient(key);
    for (let mIdx = 0; mIdx < models.length; mIdx++) {
      const iterRemaining = deadlineMs - Date.now();
      if (iterRemaining <= 1_500) break;

      const model = models[mIdx];
      try {
        const callTimeout = Math.min(perCallTimeoutMs, Math.max(4_000, iterRemaining - 500));
        const result = await runner(ai, model, AbortSignal.timeout(callTimeout));
        lastWorkingModel.set(capability, model);
        return result;
      } catch (err) {
        lastError = err;
        if (isPermanentModelNotFoundError(err)) {
          unsupportedModelsUntil.set(model, Date.now() + 30 * 60_000);
        }
        if (isKeyQuotaOrAuthError(err)) {
          markKeyCooldown(capability, key, err);
          break; // Shift to next API key immediately
        }
        const hasNextModel = mIdx < models.length - 1;
        if (
          hasNextModel &&
          (isModelUnavailableError(err) || isTimeoutOrTransientError(err))
        ) {
          continue; // Try next model on this key
        }
        if (isModelUnavailableError(err) || isTimeoutOrTransientError(err)) {
          break; // Try next API key instead of aborting on the last model
        }
        throw err;
      }
    }
  }

  // Pass 2: If keys hit 429 on model[0], try fallback models across keys
  if (
    models.length > 1 &&
    isKeyQuotaOrAuthError(lastError) &&
    Date.now() < deadlineMs - 2_000
  ) {
    for (const model of models.slice(1)) {
      for (const key of keys) {
        const remainingMs = deadlineMs - Date.now();
        if (remainingMs <= 1_500) break;

        const ai = createGeminiClient(key);
        try {
          const callTimeout = Math.min(perCallTimeoutMs, Math.max(4_000, remainingMs - 500));
          const result = await runner(ai, model, AbortSignal.timeout(callTimeout));
          lastWorkingModel.set(capability, model);
          return result;
        } catch (err) {
          lastError = err;
          if (isPermanentModelNotFoundError(err)) {
            unsupportedModelsUntil.set(model, Date.now() + 30 * 60_000);
          }
          if (
            isKeyQuotaOrAuthError(err) ||
            isModelUnavailableError(err) ||
            isTimeoutOrTransientError(err)
          ) {
            continue;
          }
          throw err;
        }
      }
    }
  }

  // Pass 3: Live ListModels recovery if static model IDs failed with 404/unsupported/timeout
  if (
    capability !== "image" &&
    (isModelUnavailableError(lastError) || isTimeoutOrTransientError(lastError)) &&
    Date.now() < deadlineMs - 2_500
  ) {
    const candidateSet = new Set(models);
    for (const key of keys) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 2_500) break;

      const liveModels = (await discoverFlashModelsForKey(key)).filter(
        (m) => !candidateSet.has(m)
      );
      if (liveModels.length === 0) continue;

      const ai = createGeminiClient(key);
      for (const liveModel of liveModels) {
        const iterRemaining = deadlineMs - Date.now();
        if (iterRemaining <= 1_500) break;
        try {
          const callTimeout = Math.min(perCallTimeoutMs, Math.max(4_000, iterRemaining - 500));
          const result = await runner(ai, liveModel, AbortSignal.timeout(callTimeout));
          lastWorkingModel.set(capability, liveModel);
          return result;
        } catch (err) {
          lastError = err;
          if (isKeyQuotaOrAuthError(err)) {
            markKeyCooldown(capability, key, err);
            break;
          }
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError || "Gemini request timed out before completing."));
}

export interface ResearchResult {
  researchBrief: string;
  sources: GroundingSource[];
}

/**
 * Step 1: Research the AI tool using Gemini with Google Search Grounding.
 * Rotates across all configured API keys first; if every key lacks search grounding
 * quota (429/403), gracefully falls back to verified-facts research mode across all keys.
 */
export async function researchAITool(
  toolName: string,
  additionalInstructions: string
): Promise<ResearchResult> {
  const prompt = [
    `Research the AI tool named "${toolName}" thoroughly.`,
    additionalInstructions
      ? `Additional context from the publisher: ${additionalInstructions}`
      : "",
    "",
    "Provide a concise, strictly factual research brief covering:",
    "1. Official name, official website domain/URL (only if well-known and certain), and creator/company.",
    "2. Core purpose and target audience (creators, developers, marketers, teams, etc.).",
    "3. Verified key features and capabilities.",
    "4. How the workflow works for a new user (step-by-step).",
    "5. Pricing model and plans — ONLY state pricing you are certain of; if pricing changes frequently or is uncertain, explicitly write 'Check the official website for current pricing'.",
    "6. Real strengths, practical use cases, and known limitations.",
    "",
    "CRITICAL RULES:",
    "- Keep the research brief concise and factual (200-280 words, crisp bullet points).",
    "- Do NOT invent features, benchmarks, release dates, URLs, or pricing.",
    "- Clearly note anything that could not be verified.",
  ]
    .filter(Boolean)
    .join("\n");

  let response;
  let researchBrief = "";
  try {
    const groundedResult = await runWithKeyAndModelFallback(
      "search",
      getTextModelCandidates("search"),
      async (ai, model, abortSignal) => {
        const res = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            temperature: 0.3,
            abortSignal,
          },
        });
        const text = extractResponseText(res);
        if (!text) {
          throw new Error(`EMPTY_RESPONSE from ${model}`);
        }
        return { res, text };
      },
      18_000,
      12_000
    );
    response = groundedResult.res;
    researchBrief = groundedResult.text;
  } catch {
    // Grounding may hit 429/403 on free tier or return empty parts on some queries;
    // fall back to standard text generation across all keys & models.
    try {
      const textResult = await runWithKeyAndModelFallback(
        "text",
        getTextModelCandidates("text"),
        async (ai, model, abortSignal) => {
          const res = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              temperature: 0.25,
              abortSignal,
            },
          });
          const text = extractResponseText(res);
          if (!text) {
            throw new Error(`EMPTY_RESPONSE from ${model}`);
          }
          return { res, text };
        },
        18_000,
        12_000
      );
      response = textResult.res;
      researchBrief = textResult.text;
    } catch (fallbackErr) {
      throw formatGeminiError(fallbackErr, "Research failed");
    }
  }

  if (!researchBrief) {
    throw new Error(`Gemini returned an empty research brief for "${toolName}".`);
  }

  const groundingChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seenUrls = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of groundingChunks) {
    const uri = chunk.web?.uri?.trim();
    const title = chunk.web?.title?.trim();
    if (!uri || !uri.startsWith("http")) continue;
    if (seenUrls.has(uri)) continue;
    seenUrls.add(uri);
    sources.push({
      title: title || new URL(uri).hostname,
      url: uri,
    });
    if (sources.length >= 8) break;
  }

  return { researchBrief, sources };
}

export interface GeneratedArticleData {
  seo: ArticleSEO;
  imagePrompt: string;
  bodyHtml: string;
}

/**
 * Steps 2 & 3: Write the full US/UK English editorial article and generate
 * complete SEO metadata + Blogger labels + bespoke image prompt.
 */
export async function generateArticleAndSeo(params: {
  toolName: string;
  youtubeUrl: string;
  additionalInstructions: string;
  researchBrief: string;
  sources: GroundingSource[];
}): Promise<GeneratedArticleData> {
  const { toolName, youtubeUrl, additionalInstructions, researchBrief, sources } =
    params;

  const sourceList =
    sources.length > 0
      ? sources.map((s, i) => `${i + 1}. ${s.title}: ${s.url}`).join("\n")
      : "Only link to the verified official homepage URL of the tool if known with certainty from the research brief; never guess or invent URLs.";

  const systemInstruction = [
    "You are a senior technology editor for 'Quant Post', a respected AI publication serving readers in the United States and the United Kingdom.",
    "Write authoritative, clear, engaging, original editorial guides in professional English suitable for US and UK readers.",
    "STRICT EDITORIAL INTEGRITY RULES:",
    "- Use ONLY verified facts from the research brief and verified sources.",
    "- NEVER invent pricing, statistics, release dates, user counts, or features.",
    "- NEVER claim hands-on testing or personal usage (e.g., never write 'I tested this for 2 weeks' or 'In our hands-on benchmark').",
    "- Avoid repetitive AI boilerplate phrases ('In today's fast-paced digital landscape', 'game-changer', 'revolutionize', 'delve into').",
    "- Avoid keyword stuffing; weave keywords naturally into headings and prose.",
  ].join("\n");

  const prompt = [
    `Create a complete, publication-ready blog article and SEO package for the AI tool: "${toolName}".`,
    `User's YouTube Tutorial URL (for context only — do NOT swap or link a different video): ${youtubeUrl}`,
    additionalInstructions
      ? `Publisher's Additional Instructions (prioritize these carefully): ${additionalInstructions}`
      : "",
    "",
    "--- VERIFIED RESEARCH BRIEF ---",
    researchBrief,
    "",
    "--- VERIFIED EXTERNAL SOURCES ---",
    sourceList,
    "",
    "ARTICLE STRUCTURE & HTML REQUIREMENTS:",
    "- Format `bodyHtml` using clean, semantic HTML tags ONLY: <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <table>/<thead>/<tbody>/<tr>/<th>/<td>, and <a href=\"...\" target=\"_blank\" rel=\"noopener noreferrer\">.",
    "- Do NOT include <html>, <head>, <body>, <article>, <h1>, <script>, <style>, or <iframe> tags inside `bodyHtml`.",
    "- Adapt this 10-part editorial structure thoughtfully to fit the specific tool:",
    "  1. Introduction (hook + why the tool matters, no generic fluff)",
    `  2. What Is ${toolName}?`,
    "  3. Key Features (well-organized list or subsections)",
    "  4. How Does It Work?",
    `  5. How to Use ${toolName} (Step-by-Step Guide)`,
    "  6. Main Use Cases",
    "  7. Pricing and Plans (factual summary; advise checking official website for latest tier changes if details vary)",
    "  8. Advantages and Limitations (balanced, objective analysis)",
    `  9. Watch Our Video Tutorial — MUST have <h2>Watch Our Video Tutorial</h2>, a short 1-2 sentence intro referencing the walkthrough video, and the exact standalone token ${YOUTUBE_EMBED_PLACEHOLDER} on its own line.`,
    "  10. Final Thoughts",
    "- Include helpful external link(s) to verified official sources using <a href=\"...\" target=\"_blank\" rel=\"noopener noreferrer\">.",
    "",
    "SEO & LABEL REQUIREMENTS:",
    "- seoTitle: Compelling, click-worthy SEO title (50-65 chars ideal) without clickbait.",
    "- metaDescription: Persuasive summary between 140 and 160 characters.",
    "- urlSlug: Clean lowercase hyphenated slug (e.g. elevenlabs-ai-voice-generator-review-guide).",
    "- primaryKeyword: Natural primary search phrase.",
    "- secondaryKeywords: 4 to 7 relevant long-tail keywords.",
    "- labels: MUST include 'AI Tools' plus 2 to 4 tightly relevant Blogger labels (examples: 'AI Voice Generator', 'AI Video Tools', 'AI Writing Tools', 'AI Productivity', 'AI Automation', 'AI Design Tools', 'AI Coding Tools'). Never add unrelated labels.",
    "- imageAltText: Descriptive, accessible alt text for the 16:9 featured image.",
    "- imagePrompt: Detailed visual art-direction prompt for a 16:9 editorial tech featured image tailored specifically to this tool's domain. MUST specify: clean modern editorial 3D/abstract technology art, white/slate/cobalt-blue studio palette or subtle dark editorial contrast, ZERO text, ZERO letters, ZERO words, ZERO watermarks, ZERO logos, no cheesy glowing brain clichés.",
    "- internalLinkSuggestions: 2 to 3 internal link ideas for Quant Post (anchorText, suggestedTopic, suggestedSlug).",
  ]
    .filter(Boolean)
    .join("\n");

  let parsed: Record<string, unknown>;
  try {
    parsed = await runWithKeyAndModelFallback(
      "text",
      getTextModelCandidates("text"),
      async (ai, model, abortSignal) => {
        const res = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            temperature: 0.6,
            abortSignal,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                seoTitle: { type: Type.STRING },
                metaDescription: { type: Type.STRING },
                urlSlug: { type: Type.STRING },
                primaryKeyword: { type: Type.STRING },
                secondaryKeywords: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                labels: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                imageAltText: { type: Type.STRING },
                imagePrompt: { type: Type.STRING },
                internalLinkSuggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      anchorText: { type: Type.STRING },
                      suggestedTopic: { type: Type.STRING },
                      suggestedSlug: { type: Type.STRING },
                    },
                    required: ["anchorText", "suggestedTopic", "suggestedSlug"],
                  },
                },
                bodyHtml: { type: Type.STRING },
              },
              required: [
                "seoTitle",
                "metaDescription",
                "urlSlug",
                "primaryKeyword",
                "secondaryKeywords",
                "labels",
                "imageAltText",
                "imagePrompt",
                "internalLinkSuggestions",
                "bodyHtml",
              ],
            },
          },
        });
        return parseArticleJsonResponse(res, model);
      },
      26_000,
      20_000
    );
  } catch (err) {
    throw formatGeminiError(err, "Article writing failed");
  }

  const seoTitle = String(parsed.seoTitle || `${toolName}: Complete Guide & Review`).trim();
  const metaDescription = String(
    parsed.metaDescription ||
      `Explore ${toolName}: features, step-by-step workflow, pricing overview, use cases, and video tutorial on Quant Post.`
  ).trim();
  const urlSlug = slugify(String(parsed.urlSlug || seoTitle));
  const primaryKeyword = String(parsed.primaryKeyword || toolName).trim();
  const secondaryKeywords = Array.isArray(parsed.secondaryKeywords)
    ? parsed.secondaryKeywords.map((k) => String(k).trim()).filter(Boolean)
    : [];
  const rawLabels = Array.isArray(parsed.labels)
    ? parsed.labels.map((l) => String(l).trim()).filter(Boolean)
    : [];
  const labels = normalizeBloggerLabels(rawLabels);
  const imageAltText = String(
    parsed.imageAltText || `Editorial illustration representing ${toolName} AI workflow`
  ).trim();
  const imagePrompt = String(
    parsed.imagePrompt ||
      `Clean minimalist editorial 3D technology illustration representing ${toolName}, sleek glassmorphic geometric workspace elements in crisp cobalt blue and slate tones, studio lighting, 16:9 widescreen composition, strictly no text, no letters, no words, no watermarks`
  ).trim();

  const internalLinkSuggestions = Array.isArray(parsed.internalLinkSuggestions)
    ? parsed.internalLinkSuggestions
        .map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            anchorText: String(obj.anchorText ?? "").trim(),
            suggestedTopic: String(obj.suggestedTopic ?? "").trim(),
            suggestedSlug: slugify(String(obj.suggestedSlug ?? "ai-tools")),
          };
        })
        .filter((s) => s.anchorText && s.suggestedTopic)
    : [];

  const bodyHtml = String(parsed.bodyHtml || "").trim();
  if (!bodyHtml) {
    throw new Error("Gemini generated an empty article body.");
  }

  return {
    seo: {
      seoTitle,
      metaDescription,
      urlSlug,
      primaryKeyword,
      secondaryKeywords,
      labels,
      imageAltText,
      internalLinkSuggestions,
    },
    imagePrompt,
    bodyHtml,
  };
}

export interface GeneratedImageResult {
  buffer: Buffer;
  mimeType: string;
}

/**
 * Step 4: Generate a bespoke 16:9 editorial featured image via Gemini Image Generation API,
 * rotating automatically across all configured API keys if one hits a limit.
 */
export async function generateFeaturedImage(params: {
  toolName: string;
  imagePrompt: string;
  customPrompt?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
}): Promise<GeneratedImageResult> {
  const { toolName, imagePrompt, customPrompt, newsCategory } = params;

  const styleLine =
    newsCategory === "financial-news"
      ? "Style: High-resolution editorial financial & markets visual journalism, dramatic studio lighting, authentic market/asset symbolism fitting the exact financial topic."
      : newsCategory === "usa-uk-news"
        ? "Style: High-resolution dignified editorial news illustration or photojournalistic editorial scene representing the exact reported people, institutions, or events without claiming to be an unedited newsroom photo."
        : "Style: High-resolution modern AI & technology editorial visual journalism, crisp lighting and depth, focused directly on the announced people, companies, or product.";

  const fullPrompt = [
    customPrompt?.trim() ? `${customPrompt.trim()}.` : imagePrompt,
    `Exact headline / subject: "${toolName}".`,
    styleLine,
    "STRICT NEGATIVE CONSTRAINTS: Absolutely NO random text, NO garbled letters, NO words, NO watermarks, NO fake news chyrons, NO logos, NO unrelated generic glowing brains.",
  ].join(" ");

  let response;
  try {
    response = await runWithKeyAndModelFallback(
      "image",
      getImageModelCandidates(),
      (ai, model, abortSignal) =>
        ai.models.generateContent({
          model,
          contents: fullPrompt,
          config: {
            responseModalities: ["IMAGE"],
            imageConfig: {
              aspectRatio: "16:9",
            },
            candidateCount: 1,
            abortSignal,
          },
        }),
      20_000,
      15_000
    );
  } catch (err) {
    throw formatGeminiError(err, "Featured image generation failed");
  }

  for (const candidate of response.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("image/")) {
        return {
          buffer: Buffer.from(part.inlineData.data, "base64"),
          mimeType: part.inlineData.mimeType,
        };
      }
    }
  }

    throw new Error(
    "Gemini did not return an image. Check that your configured Gemini API keys have access to Gemini image generation models."
  );
}

function getNewsResearchConfig(
  newsCategory: NewsCategory = "ai-news",
  newsSubcategory = ""
): { persona: string; checklist: string[] } {
  if (newsCategory === "financial-news") {
    const subLabel =
      newsSubcategory === "cryptocurrency"
        ? "Cryptocurrency & Blockchain Markets"
        : newsSubcategory === "forex"
          ? "Forex, Currencies & Central Bank Policy"
          : newsSubcategory === "stock-market"
            ? "Stock Markets, Equities & Corporate Earnings"
            : "Global Financial Markets (Stocks, Crypto & Forex)";

    return {
      persona: `You are a senior financial market analyst and investigative desk researcher specializing in ${subLabel}.`,
      checklist: [
        "1. Key market participants, tickers, companies, cryptocurrencies, currency pairs, or central banks involved and exact reported movement/decision.",
        "2. Concrete verified numbers (price moves, percentage changes, interest rate basis points, CPI/GDP figures, or earnings metrics) ONLY if verified in the source or live search — never guess numbers.",
        "3. Primary catalysts & macroeconomic context (Fed, ECB, BoE decisions, SEC/regulatory filings, earnings guidance, or liquidity flows).",
        "4. Practical market impact for retail investors, traders, and businesses in the US and UK.",
        "5. Key risks, opposing analyst views, caveats, or upcoming scheduled catalysts.",
      ],
    };
  }

  if (newsCategory === "usa-uk-news") {
    const regionLabel =
      newsSubcategory === "uk"
        ? "United Kingdom (Westminster, UK Economy & National Affairs)"
        : newsSubcategory === "usa"
          ? "United States (Washington, US National Affairs & Economy)"
          : "United States and United Kingdom National & Transatlantic Affairs";

    return {
      persona: `You are a senior national news desk researcher covering ${regionLabel}.`,
      checklist: [
        "1. Exact people, government agencies, courts, leaders, or institutions involved and what officially happened or was announced.",
        "2. Verified dates, locations, policy specifics, legislative votes, court rulings, or economic figures from reliable primary reporting.",
        "3. Clear distinction between confirmed official facts/actions versus unverified allegations, political commentary, or developing reports.",
        "4. Broader public, legal, economic, or international significance for readers in the US and UK.",
        "5. Next official steps, response from key stakeholders, and open questions.",
      ],
    };
  }

  return {
    persona: "You are an investigative AI technology news researcher.",
    checklist: [
      "1. Who is involved (companies, labs, researchers, or regulators) and exact announcement details.",
      "2. Concrete facts, numbers, benchmarks, pricing, availability, or release timeline ONLY if verified in the source or search.",
      "3. Technical or business context: how this compares to prior releases or competing platforms.",
      "4. Industry impact for developers, enterprises, and everyday users in the US and UK.",
      "5. Any caveats, limitations, or unanswered questions.",
    ],
  };
}

/**
 * Step 1 (News Hub): Deeply research a breaking story across AI News, Financial News,
 * or USA / UK News using source context + category-aware Gemini Search Grounding.
 */
export async function researchAINews(params: {
  headline: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  sourceUrl?: string;
  sourceName?: string;
  sourceSummary?: string;
  newsDate?: string;
  additionalInstructions: string;
}): Promise<ResearchResult> {
  const {
    headline,
    newsCategory = "ai-news",
    newsSubcategory = "",
    sourceUrl,
    sourceName,
    sourceSummary,
    newsDate,
    additionalInstructions,
  } = params;

  const scrapedSource = sourceUrl
    ? await fetchSourceArticleContext(sourceUrl)
    : null;

  const researchCfg = getNewsResearchConfig(newsCategory, newsSubcategory);

  const contextLines = [
    `News Category: ${newsCategory}${newsSubcategory ? ` (${newsSubcategory})` : ""}`,
    `News Headline / Story: "${headline}"`,
    sourceName ? `Reported Outlet: ${sourceName}` : "",
    newsDate ? `Reported Date: ${newsDate}` : `Current Date: ${new Date().toISOString().slice(0, 10)}`,
    sourceUrl ? `Primary Source URL: ${scrapedSource?.finalUrl || sourceUrl}` : "",
    sourceSummary ? `Verified Feed Summary: ${sourceSummary}` : "",
    additionalInstructions
      ? `Publisher Instructions: ${additionalInstructions}`
      : "",
    scrapedSource?.excerpt
      ? `\n--- SOURCE ARTICLE EXCERPT ---\n${scrapedSource.excerpt}\n`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const prompt = [
    researchCfg.persona,
    "Analyze and research this breaking news story thoroughly using recent, authoritative facts:",
    contextLines,
    "",
    "Produce a strictly factual, journalist-grade research dossier covering:",
    ...researchCfg.checklist,
    "",
    "CRITICAL RULES:",
    "- Keep the research dossier concise and factual (220-300 words, crisp bullet points).",
    "- NEVER fabricate quotes, stats, prices, benchmarks, dates, or URLs.",
    "- Clearly separate verified facts from allegations, analyst speculation, or unconfirmed reports.",
    "- Prioritize recent developments — never present old news as newly breaking.",
  ].join("\n");

  let response;
  let researchBrief = "";
  try {
    const groundedResult = await runWithKeyAndModelFallback(
      "search",
      getTextModelCandidates("search"),
      async (ai, model, abortSignal) => {
        const res = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            temperature: 0.25,
            abortSignal,
          },
        });
        const text = extractResponseText(res);
        if (!text) {
          throw new Error(`EMPTY_RESPONSE from ${model}`);
        }
        return { res, text };
      },
      18_000,
      12_000
    );
    response = groundedResult.res;
    researchBrief = groundedResult.text;
  } catch {
    try {
      const textResult = await runWithKeyAndModelFallback(
        "text",
        getTextModelCandidates("text"),
        async (ai, model, abortSignal) => {
          const res = await ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              temperature: 0.25,
              abortSignal,
            },
          });
          const text = extractResponseText(res);
          if (!text) {
            throw new Error(`EMPTY_RESPONSE from ${model}`);
          }
          return { res, text };
        },
        18_000,
        12_000
      );
      response = textResult.res;
      researchBrief = textResult.text;
    } catch (fallbackErr) {
      throw formatGeminiError(fallbackErr, "AI News research failed");
    }
  }

  if (!researchBrief) {
    throw new Error(`Gemini returned an empty research brief for "${headline}".`);
  }

  const seenUrls = new Set<string>();
  const sources: GroundingSource[] = [];

  if (sourceUrl && /^https?:\/\//i.test(sourceUrl)) {
    const resolved = scrapedSource?.finalUrl || sourceUrl;
    seenUrls.add(resolved);
    sources.push({
      title:
        scrapedSource?.title ||
        sourceName ||
        new URL(resolved).hostname.replace(/^www\./, ""),
      url: resolved,
    });
  }

  const groundingChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const chunk of groundingChunks) {
    const uri = chunk.web?.uri?.trim();
    const title = chunk.web?.title?.trim();
    if (!uri || !uri.startsWith("http")) continue;
    if (seenUrls.has(uri)) continue;
    seenUrls.add(uri);
    sources.push({
      title: title || new URL(uri).hostname,
      url: uri,
    });
    if (sources.length >= 8) break;
  }

  return { researchBrief, sources };
}

function getNewsEditorialConfig(
  newsCategory: NewsCategory = "ai-news",
  newsSubcategory = ""
): {
  systemPersona: string;
  sectionGuidance: string[];
  labelGuidance: string;
  imagePromptGuidance: string;
} {
  if (newsCategory === "financial-news") {
    const subHint =
      newsSubcategory === "cryptocurrency"
        ? "include 'Cryptocurrency' and relevant asset tags (e.g. 'Bitcoin', 'Ethereum', 'Blockchain')"
        : newsSubcategory === "forex"
          ? "include 'Forex' and relevant macro/currency tags (e.g. 'Federal Reserve', 'Central Banks', 'Currency Markets')"
          : newsSubcategory === "stock-market"
            ? "include 'Stock Market' and relevant equity tags (e.g. 'NASDAQ', 'S&P 500', 'Earnings')"
            : "include relevant tags such as 'Stock Market', 'Cryptocurrency', 'Forex', or 'Markets'";

    return {
      systemPersona:
        "You are a senior financial and markets editor at 'Quant Post', writing clear, authoritative market journalism (similar to Bloomberg, Reuters Markets, or Financial Times) for US and UK readers.",
      sectionGuidance: [
        "  * Key Market Takeaways (concise bullet summary of the move, catalyst, and affected assets)",
        "  * What Happened: Market Move & Core Details (verified figures and official statements only)",
        "  * Key Drivers Behind the Move (earnings, regulation, macro data, or central bank policy)",
        "  * Why This Matters for Investors & Global Markets",
        "  * What to Watch Next / Risks Ahead",
      ],
      labelGuidance: `- labels: MUST include exact 'Financial News' first, plus 2 to 4 tightly relevant Blogger labels (${subHint}). Never replace 'Financial News'.`,
      imagePromptGuidance:
        "- imagePrompt: Write a concrete, story-specific 16:9 editorial visual description depicting the EXACT asset, institution, or public figure in this headline (for example: if Bitcoin, a realistic studio close-up of a metallic Bitcoin hardware medallion over an atmospheric financial trading screen glow; if NVIDIA/Apple earnings, sleek semiconductor/hardware and Wall Street trading floor bokeh; if Fed/BoE/Forex, neoclassical central bank facade or crisp dollar/pound/euro currency symbols in dramatic editorial lighting). STRICTLY zero readable text overlays, zero gibberish chart numbers, zero watermarks.",
    };
  }

  if (newsCategory === "usa-uk-news") {
    const sub = newsSubcategory.trim().toLowerCase();
    const languageTone =
      sub === "uk"
        ? "British English (appropriate for UK readers, similar to BBC News / Financial Times / The Guardian)"
        : "clear authoritative American/international journalism English (similar to Associated Press / Reuters / NPR)";

    const labelSpec =
      sub === "uk"
        ? "MUST include exact 'UK News' first, plus 2 to 4 relevant tags (e.g., 'Westminster', 'UK Economy', 'Breaking News', 'Policy')."
        : sub === "usa"
          ? "MUST include exact 'USA News' first, plus 2 to 4 relevant tags (e.g., 'Washington', 'US Economy', 'Breaking News', 'Policy')."
          : "MUST include exact 'USA News' first AND 'UK News' as an additional label, plus 1 to 3 relevant tags (e.g., 'World News', 'Breaking News', 'Transatlantic').";

    return {
      systemPersona: `You are a senior national affairs editor at 'Quant Post', writing accurate, balanced breaking news journalism in ${languageTone}. Distinguish verified facts from allegations or developing claims.`,
      sectionGuidance: [
        "  * Key Facts at a Glance (bullet summary clearly distinguishing confirmed developments from developing claims)",
        "  * What Happened & Timeline of Events",
        "  * Official Statements & Political/Public Response",
        "  * Why This Matters: National & Transatlantic Impact",
        "  * What Happens Next",
      ],
      labelGuidance: `- labels: ${labelSpec} Never drop 'USA News' or 'UK News'.`,
      imagePromptGuidance:
        "- imagePrompt: Write a specific, dignified 16:9 editorial news visual directly depicting the actual person, institution, city, or event reported (for example: if Donald Trump or Keir Starmer is the central subject, depict a recognizable editorial portrait/podium scene of that public figure with authentic press lighting; if Congress/White House/Westminster/Supreme Court, depict that iconic civic building and atmosphere). Use realistic editorial illustration/photojournalistic art aesthetics without fabricating deceptive fake news-camera overlays, watermarks, or garbled text.",
    };
  }

  return {
    systemPersona:
      "You are a senior AI news editor at 'Quant Post', writing breaking technology journalism for US and UK readers (similar to The Verge, Ars Technica, or MIT Technology Review).",
    sectionGuidance: [
      "  * Key Highlights (bullet summary / Key Takeaways box via <ul> or <blockquote>)",
      "  * What Happened & Core Details",
      "  * Why This Matters for the AI Industry (and Users/Developers)",
      "  * How It Compares / Availability & Access (only verified facts)",
      "  * What Happens Next / Bottom Line",
    ],
    labelGuidance:
      "- labels: MUST include exact 'AI News' first, plus 2 to 4 tightly relevant Blogger labels (e.g., 'Artificial Intelligence', 'OpenAI', 'Google AI', 'AI Models', 'AI Agents', 'AI Policy', 'Technology'). Never replace 'AI News'.",
    imagePromptGuidance:
      "- imagePrompt: Write a concrete, story-specific 16:9 editorial art prompt tailored to the EXACT people, companies, and announcement in this story (for example: if Sam Altman and OpenAI, depict Sam Altman in a clean modern glass research keynote studio; if robotics or chips, depict realistic precision robotics or silicon wafers in dramatic studio lighting). Strictly NO generic floating glowing brains, NO garbled text, NO fake logos, NO watermarks.",
  };
}

/**
 * Steps 2 & 3 (News Hub): Write a compelling, reader-hooked US/UK journalism article
 * tailored to AI News, Financial News, or USA / UK News + SEO metadata + mandatory labels.
 */
export async function generateNewsArticleAndSeo(params: {
  headline: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  youtubeUrl?: string;
  additionalInstructions: string;
  researchBrief: string;
  sources: GroundingSource[];
}): Promise<GeneratedArticleData> {
  const {
    headline,
    newsCategory = "ai-news",
    newsSubcategory = "",
    youtubeUrl,
    additionalInstructions,
    researchBrief,
    sources,
  } = params;

  const editorialCfg = getNewsEditorialConfig(newsCategory, newsSubcategory);
  const labelReqs = resolveBloggerLabelRequirements({
    contentType: newsCategory,
    newsCategory,
    newsSubcategory,
  });

  const sourceList =
    sources.length > 0
      ? sources.map((s, i) => `${i + 1}. ${s.title}: ${s.url}`).join("\n")
      : "Cite only verified organization names without inventing URLs.";

  const systemInstruction = [
    editorialCfg.systemPersona,
    "Your goal is to hook readers immediately from the first sentence and deliver crisp, original, trustworthy reporting.",
    "STRICT INTEGRITY RULES:",
    "- Report ONLY verified facts from the research dossier and sources.",
    "- Clearly separate verified facts from allegations, analyst opinions, or developing reports.",
    "- NEVER invent statistics, stock/crypto prices, benchmarks, quotes, release dates, or prices.",
    "- NEVER use robotic clichés ('In today's rapidly evolving world', 'delve into', 'game-changer', 'revolutionize').",
    "- Avoid keyword stuffing; write for human clarity and editorial authority.",
  ].join("\n");

  const hasVideo = Boolean(youtubeUrl?.trim());
  const sectionsWithVideo = hasVideo
    ? [
        ...editorialCfg.sectionGuidance.slice(0, -1),
        `  * Related Video Coverage (must include ${YOUTUBE_EMBED_PLACEHOLDER})`,
        editorialCfg.sectionGuidance[editorialCfg.sectionGuidance.length - 1],
      ]
    : editorialCfg.sectionGuidance;

  const prompt = [
    `Write a high-impact, original breaking news article and SEO package about: "${headline}".`,
    hasVideo
      ? `Optional YouTube Video to embed: ${youtubeUrl} (place the exact token ${YOUTUBE_EMBED_PLACEHOLDER} inside a short video section)`
      : "No YouTube video provided — do NOT include any video embed placeholder or fake video section.",
    additionalInstructions
      ? `Publisher Instructions (prioritize carefully): ${additionalInstructions}`
      : "",
    "",
    "--- VERIFIED NEWS RESEARCH DOSSIER ---",
    researchBrief,
    "",
    "--- VERIFIED SOURCES ---",
    sourceList,
    "",
    "ARTICLE STRUCTURE & HTML REQUIREMENTS:",
    "- Format `bodyHtml` using clean, semantic HTML tags ONLY: <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <table>/<thead>/<tbody>/<tr>/<th>/<td>, and <a href=\"...\" target=\"_blank\" rel=\"noopener noreferrer\">.",
    "- Do NOT include <html>, <head>, <body>, <article>, <h1>, <script>, <style>, or <iframe> tags inside `bodyHtml`.",
    "- Open with a crisp, punchy 2-paragraph lead (no generic throat-clearing) explaining what happened and why readers should care right now.",
    "- Organize the body with scannable editorial sections such as:",
    ...sectionsWithVideo,
    "- Include 1 to 3 contextual external links to verified sources above using <a href=\"...\" target=\"_blank\" rel=\"noopener noreferrer\">.",
    "",
    "SEO & LABEL REQUIREMENTS:",
    "- seoTitle: Crisp, compelling news headline (52-68 chars) that earns clicks honestly without clickbait.",
    "- metaDescription: Engaging 140-160 character summary.",
    "- urlSlug: Clean lowercase hyphenated slug.",
    "- primaryKeyword: Natural search topic.",
    "- secondaryKeywords: 4 to 7 relevant search terms.",
    editorialCfg.labelGuidance,
    "- imageAltText: Descriptive alt text reflecting the actual subject of the 16:9 featured cover image.",
    editorialCfg.imagePromptGuidance,
    "- internalLinkSuggestions: 2 to 3 internal link ideas for Quant Post.",
  ]
    .filter(Boolean)
    .join("\n");

  let parsed: Record<string, unknown>;
  try {
    parsed = await runWithKeyAndModelFallback(
      "text",
      getTextModelCandidates("text"),
      async (ai, model, abortSignal) => {
        const res = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            temperature: 0.65,
            abortSignal,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                seoTitle: { type: Type.STRING },
                metaDescription: { type: Type.STRING },
                urlSlug: { type: Type.STRING },
                primaryKeyword: { type: Type.STRING },
                secondaryKeywords: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                labels: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                imageAltText: { type: Type.STRING },
                imagePrompt: { type: Type.STRING },
                internalLinkSuggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      anchorText: { type: Type.STRING },
                      suggestedTopic: { type: Type.STRING },
                      suggestedSlug: { type: Type.STRING },
                    },
                    required: ["anchorText", "suggestedTopic", "suggestedSlug"],
                  },
                },
                bodyHtml: { type: Type.STRING },
              },
              required: [
                "seoTitle",
                "metaDescription",
                "urlSlug",
                "primaryKeyword",
                "secondaryKeywords",
                "labels",
                "imageAltText",
                "imagePrompt",
                "internalLinkSuggestions",
                "bodyHtml",
              ],
            },
          },
        });
        return parseArticleJsonResponse(res, model);
      },
      26_000,
      20_000
    );
  } catch (err) {
    throw formatGeminiError(err, "AI News article writing failed");
  }

  const seoTitle = String(parsed.seoTitle || headline).trim();
  const metaDescription = String(
    parsed.metaDescription ||
      `Latest AI News on Quant Post: ${headline}. Full breakdown, key details, and industry impact.`
  ).trim();
  const urlSlug = slugify(String(parsed.urlSlug || seoTitle));
  const primaryKeyword = String(parsed.primaryKeyword || headline).trim();
  const secondaryKeywords = Array.isArray(parsed.secondaryKeywords)
    ? parsed.secondaryKeywords.map((k) => String(k).trim()).filter(Boolean)
    : [];
  const rawLabels = Array.isArray(parsed.labels)
    ? parsed.labels.map((l) => String(l).trim()).filter(Boolean)
    : [];
  const labels = normalizeBloggerLabels(
    rawLabels,
    labelReqs.primaryLabel,
    labelReqs.requiredLabels
  );
  const imageAltText = String(
    parsed.imageAltText || `Editorial cover visual for ${seoTitle}`
  ).trim();
  const imagePrompt = String(
    parsed.imagePrompt ||
      (newsCategory === "financial-news"
        ? `Editorial financial market journalism artwork representing ${seoTitle}, refined architectural lighting, authentic market symbolism, 16:9 widescreen composition`
        : newsCategory === "usa-uk-news"
          ? `Editorial national news illustration representing ${seoTitle}, dignified civic journalism composition, dramatic natural lighting, 16:9 widescreen framing`
          : `Modern editorial technology visual journalism representing ${seoTitle}, crisp studio lighting, cobalt blue and slate palette, 16:9 widescreen composition`)
  ).trim();

  const internalLinkSuggestions = Array.isArray(parsed.internalLinkSuggestions)
    ? parsed.internalLinkSuggestions
        .map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            anchorText: String(obj.anchorText ?? "").trim(),
            suggestedTopic: String(obj.suggestedTopic ?? "").trim(),
            suggestedSlug: slugify(String(obj.suggestedSlug ?? "ai-news")),
          };
        })
        .filter((s) => s.anchorText && s.suggestedTopic)
    : [];

  const bodyHtml = String(parsed.bodyHtml || "").trim();
  if (!bodyHtml) {
    throw new Error("Gemini generated an empty news article body.");
  }

  return {
    seo: {
      seoTitle,
      metaDescription,
      urlSlug,
      primaryKeyword,
      secondaryKeywords,
      labels,
      imageAltText,
      internalLinkSuggestions,
    },
    imagePrompt,
    bodyHtml,
  };
}

export type SocialPlatform = "bluesky" | "mastodon" | "facebook" | "telegram";

/**
 * Crafts a high-converting social post tailored for US & UK readers:
 * scroll-stopping hook + short teaser excerpt + exact blog URL + hashtags.
 */
export async function generateSocialPostText(
  article: ArticleRecord,
  platform: SocialPlatform
): Promise<string> {
  const blogUrl = article.bloggerUrl?.trim() || "";
  const category = article.newsCategory ?? article.contentType;
  const isTool = category === "ai-tools";
  const articleTypeLabel =
    category === "financial-news"
      ? "Breaking Financial & Market News"
      : category === "usa-uk-news"
        ? "Breaking USA & UK National News"
        : category === "ai-news"
          ? "Breaking AI News"
          : "AI Tool Guide & Review";

  const bodyExcerpt = article.bodyHtml
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1100);

  const tags = getBlueskyTagsForArticle(article);
  const telegramChannel =
    platform !== "telegram" ? await getTelegramChannel() : null;
  const telegramUrl = telegramChannel?.channelUrl?.trim() || "";

  const platformConfig: Record<
    SocialPlatform,
    {
      label: string;
      maxTotal: number;
      urlBlock: string;
      styleRule: string;
      fallback: () => string;
    }
  > = {
    bluesky: {
      label: "Bluesky",
      maxTotal: 292,
      urlBlock: [
        blogUrl ? `\n\nRead more: ${blogUrl}` : "",
        telegramUrl
          ? `${blogUrl ? "\n" : "\n\n"}📲 Instant updates: ${telegramUrl}`
          : "",
      ].join(""),
      styleRule: "Output ONLY the hook + 1-2 short teaser sentences",
      fallback: () => buildFallbackBlueskyText(article, telegramUrl),
    },
    mastodon: {
      label: "Mastodon",
      maxTotal: 485,
      urlBlock: [
        blogUrl ? `\n\nRead the full breakdown: ${blogUrl}` : "",
        telegramUrl
          ? `\n\n⚡ Want breaking updates faster? Join our Telegram channel: ${telegramUrl}`
          : "",
      ].join(""),
      styleRule: "Output ONLY the hook + 2 punchy, informative sentences with concrete insight",
      fallback: () => buildFallbackMastodonText(article, telegramUrl),
    },
    facebook: {
      label: "Facebook Page",
      maxTotal: 900,
      urlBlock: [
        blogUrl
          ? `\n\n${isTool ? "Read the full guide & video walkthrough" : "Read the full report on Quant Post"}:\n${blogUrl}`
          : "",
        telegramUrl
          ? `\n\n📲 Want breaking updates the moment they drop? Join our Telegram channel:\n${telegramUrl}`
          : "",
      ].join(""),
      styleRule:
        "Output ONLY a crisp 1-line hook followed by a short 2-3 sentence editorial summary designed to spark conversation and clicks",
      fallback: () => buildFallbackFacebookText(article, telegramUrl),
    },
    telegram: {
      label: "Telegram Channel",
      maxTotal: 950,
      urlBlock: blogUrl
        ? `\n\n${isTool ? "Read the full guide & tutorial" : "Read the full report on Quant Post"}:\n${blogUrl}`
        : "",
      styleRule:
        "Output ONLY a punchy headline hook followed by 2-3 concise bullet-style or editorial takeaway sentences for Telegram subscribers",
      fallback: () => buildFallbackTelegramText(article),
    },
  };

  const cfg = platformConfig[platform];
  const reservedLen = countGraphemes(`${cfg.urlBlock}\n\n${tags}`);
  const maxBodyChars = Math.max(80, cfg.maxTotal - reservedLen);

  const prompt = [
    `Write an engaging ${cfg.label} post to attract US & UK readers to click through to our full ${isTool ? "guide" : "news report"}.`,
    `Article Type: ${articleTypeLabel}`,
    `Title: ${article.seo.seoTitle}`,
    `Summary: ${article.seo.metaDescription}`,
    `Excerpt: ${bodyExcerpt}`,
    "",
    "STRICT REQUIREMENTS:",
    `- ${cfg.styleRule} (DO NOT include any URL or hashtags — I will append the URL and hashtags myself).`,
    `- Keep your output strictly under ${maxBodyChars} characters so the final post fits ${cfg.label}'s limit.`,
    "- Start with a sharp, curiosity-driven US/UK editorial hook (bold insight, key takeaway, or clear value proposition — NO spammy clickbait, NO 'In today's fast-paced world').",
    "- Leave the reader wanting the full breakdown on our site.",
  ].join("\n");

  try {
    const response = await runWithKeyAndModelFallback(
      "text",
      getTextModelCandidates(),
      (ai, model, abortSignal) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0.7,
            abortSignal,
          },
        }),
      15_000,
      10_000
    );

    let hookPart = (response.text ?? "")
      .trim()
      .replace(/^["']|["']$/g, "")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/#[a-zA-Z0-9_]+/g, "")
      .trim();

    if (!hookPart) {
      return cfg.fallback();
    }

    if (countGraphemes(hookPart) > maxBodyChars) {
      hookPart =
        Array.from(hookPart)
          .slice(0, maxBodyChars - 1)
          .join("")
          .trimEnd() + "…";
    }

    return `${hookPart}${cfg.urlBlock}${platform === "facebook" ? "\n\n" : "\n"}${tags}`.trim();
  } catch {
    return cfg.fallback();
  }
}

export async function generateBlueskyPostText(
  article: ArticleRecord
): Promise<string> {
  return generateSocialPostText(article, "bluesky");
}
