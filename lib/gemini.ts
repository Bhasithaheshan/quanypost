import { GoogleGenAI, Type } from "@google/genai";
import type { ArticleSEO, GroundingSource } from "./types";
import {
  MANDATORY_NEWS_LABEL,
  normalizeBloggerLabels,
  slugify,
} from "./validation";
import { YOUTUBE_EMBED_PLACEHOLDER } from "./html-builder";
import { fetchSourceArticleContext } from "./news-discovery";
import { buildFallbackBlueskyText, countGraphemes } from "./bluesky";
import type { ArticleRecord } from "./types";
import { decryptSecret } from "./crypto";
import { listStoredGeminiKeys } from "./storage";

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
}): Promise<GeneratedImageResult> {
  const { toolName, imagePrompt, customPrompt } = params;

  const fullPrompt = [
    customPrompt?.trim() ? `${customPrompt.trim()}.` : imagePrompt,
    `Subject context: Editorial blog cover visual tailored to the AI software "${toolName}".`,
    "Style: High-resolution modern technology editorial illustration, minimalist crisp composition, refined cobalt blue and cool slate lighting accents.",
    "STRICT NEGATIVE CONSTRAINTS: Absolutely NO text, NO letters, NO words, NO numbers, NO UI labels, NO watermarks, NO logos, NO generic glowing brains or clichéd humanoid robots.",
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

/**
 * Step 1 (AI News): Deeply research a specific breaking AI news story by
 * fetching readable context from the source URL + Gemini Search Grounding (if available).
 */
export async function researchAINews(params: {
  headline: string;
  sourceUrl?: string;
  sourceName?: string;
  sourceSummary?: string;
  newsDate?: string;
  additionalInstructions: string;
}): Promise<ResearchResult> {
  const {
    headline,
    sourceUrl,
    sourceName,
    sourceSummary,
    newsDate,
    additionalInstructions,
  } = params;

  const scrapedSource = sourceUrl
    ? await fetchSourceArticleContext(sourceUrl)
    : null;

  const contextLines = [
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
    "You are an investigative AI technology news researcher.",
    "Analyze and research this breaking AI news story thoroughly:",
    contextLines,
    "",
    "Produce a strictly factual, journalist-grade research dossier covering:",
    "1. Who is involved (companies, labs, researchers, or regulators) and exact announcement details.",
    "2. Concrete facts, numbers, benchmarks, pricing, availability, or release timeline ONLY if verified in the source or search.",
    "3. Technical or business context: how this compares to prior releases or competing platforms.",
    "4. Industry impact for developers, enterprises, and everyday users in the US and UK.",
    "5. Any caveats, limitations, or unanswered questions.",
    "",
    "CRITICAL RULES:",
    "- Keep the research dossier concise and factual (200-280 words, crisp bullet points).",
    "- NEVER fabricate quotes, stats, benchmarks, dates, or URLs.",
    "- If the excerpt only covers part of the story, stick strictly to verifiable facts and context.",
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

/**
 * Steps 2 & 3 (AI News): Write a compelling, reader-hooked US/UK journalism article
 * for the breaking AI news story + SEO metadata + "AI News" Blogger labels.
 */
export async function generateNewsArticleAndSeo(params: {
  headline: string;
  youtubeUrl?: string;
  additionalInstructions: string;
  researchBrief: string;
  sources: GroundingSource[];
}): Promise<GeneratedArticleData> {
  const { headline, youtubeUrl, additionalInstructions, researchBrief, sources } =
    params;

  const sourceList =
    sources.length > 0
      ? sources.map((s, i) => `${i + 1}. ${s.title}: ${s.url}`).join("\n")
      : "Cite only verified organization names without inventing URLs.";

  const systemInstruction = [
    "You are a senior AI news editor at 'Quant Post', writing breaking technology journalism for US and UK readers.",
    "Your goal is to make readers immediately hooked from the first sentence and keep them reading to the end — clear, sharp, insightful, journalistic English (like The Verge, Ars Technica, or MIT Technology Review).",
    "STRICT INTEGRITY RULES:",
    "- Report ONLY verified facts from the research dossier and sources.",
    "- NEVER invent statistics, benchmarks, quotes, release dates, or prices.",
    "- NEVER use robotic clichés ('In today's rapidly evolving world', 'delve into', 'game-changer', 'revolutionize').",
    "- Avoid keyword stuffing; write for human curiosity and clarity.",
  ].join("\n");

  const hasVideo = Boolean(youtubeUrl?.trim());

  const prompt = [
    `Write a high-impact, reader-friendly breaking AI news article and SEO package about: "${headline}".`,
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
    "- Open with a crisp, punchy 2-paragraph lead (no generic throat-clearing) explaining what just happened and why readers should care right now.",
    "- Organize the body with scannable editorial sections such as:",
    "  * Key Highlights (bullet summary / Key Takeaways box via <ul> or <blockquote>)",
    "  * What Happened & Core Details",
    "  * Why This Matters for the AI Industry (and Users/Developers)",
    "  * How It Compares / Availability & Access (only verified facts)",
    hasVideo
      ? `  * Related Video Coverage (must include ${YOUTUBE_EMBED_PLACEHOLDER})`
      : "",
    "  * What Happens Next / Bottom Line",
    "- Include 1 to 3 contextual external links to verified sources above using <a href=\"...\" target=\"_blank\" rel=\"noopener noreferrer\">.",
    "",
    "SEO & LABEL REQUIREMENTS:",
    "- seoTitle: Crisp, compelling news headline (52-68 chars) that earns clicks honestly without clickbait.",
    "- metaDescription: Engaging 140-160 character summary.",
    "- urlSlug: Clean lowercase hyphenated slug.",
    "- primaryKeyword: Natural search topic.",
    "- secondaryKeywords: 4 to 7 relevant search terms.",
    "- labels: MUST include 'AI news' (exact lowercase 'n') plus 2 to 4 tightly relevant Blogger labels (e.g., 'OpenAI', 'Google AI', 'AI Models', 'AI Agents', 'AI Policy', 'Tech Updates'). Never add unrelated labels.",
    "- imageAltText: Descriptive alt text for the 16:9 news cover image.",
    "- imagePrompt: High-impact editorial news illustration prompt tailored to this exact story — sleek modern tech journalism art, cobalt blue and crisp slate tones, ZERO text, ZERO letters, ZERO words, ZERO watermarks, ZERO logos.",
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
  const labels = normalizeBloggerLabels(rawLabels, MANDATORY_NEWS_LABEL);
  const imageAltText = String(
    parsed.imageAltText || `Editorial cover visual for ${seoTitle}`
  ).trim();
  const imagePrompt = String(
    parsed.imagePrompt ||
      `Sleek modern editorial technology journalism artwork representing ${seoTitle}, dramatic cobalt blue and cool slate lighting, minimalist 16:9 composition, strictly no text, no letters, no words, no watermarks`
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

/**
 * Crafts a high-converting Bluesky post (<= 295 graphemes) tailored for US tech/AI
 * readers: scroll-stopping hook + short teaser excerpt + exact blog URL + 2 hashtags.
 */
export async function generateBlueskyPostText(
  article: ArticleRecord
): Promise<string> {
  const blogUrl = article.bloggerUrl?.trim() || "";
  const isNews = article.contentType === "ai-news";

  const bodyExcerpt = article.bodyHtml
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);

  const tags = isNews ? "#AINews #AI" : "#AITools #AI";
  const urlBlock = blogUrl ? `\n\nRead more: ${blogUrl}` : "";
  const reservedLen = countGraphemes(`${urlBlock}\n${tags}`);
  const maxBodyChars = Math.max(80, 292 - reservedLen);

  const prompt = [
    "Write an engaging Bluesky post to attract US AI & tech readers to click through to our full blog article.",
    `Article Type: ${isNews ? "Breaking AI News" : "AI Tool Guide & Review"}`,
    `Title: ${article.seo.seoTitle}`,
    `Summary: ${article.seo.metaDescription}`,
    `Excerpt: ${bodyExcerpt}`,
    "",
    "STRICT REQUIREMENTS:",
    `- Output ONLY the hook + 1-2 short teaser sentences (DO NOT include any URL or hashtags — I will append the URL and hashtags myself).`,
    `- Keep your output strictly under ${maxBodyChars} characters so the final post fits Bluesky's 300-character limit.`,
    "- Start with a sharp, curiosity-driven US editorial hook (e.g. a bold insight, surprising takeaway, or clear value proposition — NO spammy clickbait, NO 'In today's fast-paced world').",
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
      return buildFallbackBlueskyText(article);
    }

    if (countGraphemes(hookPart) > maxBodyChars) {
      hookPart =
        Array.from(hookPart)
          .slice(0, maxBodyChars - 1)
          .join("")
          .trimEnd() + "…";
    }

    return `${hookPart}${urlBlock}\n${tags}`.trim();
  } catch {
    return buildFallbackBlueskyText(article);
  }
}
