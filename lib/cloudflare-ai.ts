import { decryptSecret } from "./crypto";
import { listStoredCloudflareAccounts } from "./storage";
import type { NewsCategory } from "./types";

export const DEFAULT_CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";

export interface CloudflareRuntimeCredential {
  id: string;
  label: string;
  accountId: string;
  apiToken: string;
  preferredModel?: string;
  source: "dashboard" | "env";
}

// Per-credential cooldown map (epoch ms)
const cfCooldownUntil = new Map<string, number>();

export function clearCloudflareCooldowns(): void {
  cfCooldownUntil.clear();
}

/**
 * Collects Cloudflare Workers AI credentials configured via environment variables:
 * - CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN
 * - CLOUDFLARE_ACCOUNT_ID_1..10 + CLOUDFLARE_API_TOKEN_1..10
 */
export function getEnvCloudflareCredentials(): CloudflareRuntimeCredential[] {
  const items: CloudflareRuntimeCredential[] = [];

  const primaryId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const primaryToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (
    primaryId &&
    primaryToken &&
    !primaryId.startsWith("your-") &&
    !primaryToken.startsWith("your-")
  ) {
    items.push({
      id: "env:primary",
      label: "Environment Primary",
      accountId: primaryId,
      apiToken: primaryToken,
      preferredModel: process.env.CLOUDFLARE_IMAGE_MODEL?.trim() || undefined,
      source: "env",
    });
  }

  const numberedIndices = Object.keys(process.env)
    .map((key) => {
      const match = key.match(/^CLOUDFLARE_ACCOUNT_ID_(\d+)$/);
      return match ? Number(match[1]) : null;
    })
    .filter((n): n is number => n !== null && !Number.isNaN(n))
    .sort((a, b) => a - b);

  for (const idx of numberedIndices) {
    const accountId = process.env[`CLOUDFLARE_ACCOUNT_ID_${idx}`]?.trim();
    const apiToken = process.env[`CLOUDFLARE_API_TOKEN_${idx}`]?.trim();
    if (
      accountId &&
      apiToken &&
      !accountId.startsWith("your-") &&
      !apiToken.startsWith("your-")
    ) {
      items.push({
        id: `env:${idx}`,
        label: `Environment #${idx}`,
        accountId,
        apiToken,
        preferredModel: process.env.CLOUDFLARE_IMAGE_MODEL?.trim() || undefined,
        source: "env",
      });
    }
  }

  return items;
}

/**
 * Returns all active Cloudflare Workers AI credentials (Dashboard-saved first, then Env),
 * deduplicated by (accountId + apiToken).
 */
export async function getAllCloudflareCredentials(): Promise<
  CloudflareRuntimeCredential[]
> {
  const stored = await listStoredCloudflareAccounts();
  const dashboardCreds: CloudflareRuntimeCredential[] = [];

  for (const item of stored) {
    try {
      const apiToken = decryptSecret(item.encryptedToken).trim();
      if (!item.accountId || !apiToken) continue;
      dashboardCreds.push({
        id: item.id,
        label: item.label,
        accountId: item.accountId.trim(),
        apiToken,
        preferredModel: item.model?.trim() || undefined,
        source: "dashboard",
      });
    } catch {
      // Skip unreadable encrypted entry (e.g. if SESSION_SECRET changed)
    }
  }

  const combined = [...dashboardCreds, ...getEnvCloudflareCredentials()];
  const seen = new Set<string>();
  const unique: CloudflareRuntimeCredential[] = [];
  for (const cred of combined) {
    const fingerprint = `${cred.accountId}:${cred.apiToken}`;
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    unique.push(cred);
  }

  return unique;
}

function getOrderedCloudflareCredentials(
  creds: CloudflareRuntimeCredential[]
): CloudflareRuntimeCredential[] {
  const now = Date.now();
  const active: CloudflareRuntimeCredential[] = [];
  const cooling: CloudflareRuntimeCredential[] = [];

  for (const cred of creds) {
    const fingerprint = `${cred.accountId}:${cred.apiToken}`;
    const until = cfCooldownUntil.get(fingerprint) ?? 0;
    if (until > now) {
      cooling.push(cred);
    } else {
      if (until > 0) cfCooldownUntil.delete(fingerprint);
      active.push(cred);
    }
  }

  return active.length > 0 ? [...active, ...cooling] : cooling;
}

function markCloudflareCooldown(
  cred: CloudflareRuntimeCredential,
  errMessage: string
): void {
  const fingerprint = `${cred.accountId}:${cred.apiToken}`;
  let durationMs = 65_000;
  if (/401|403|Authentication|Unauthorized|Invalid access token/i.test(errMessage)) {
    durationMs = 15 * 60_000;
  } else if (/neuron|daily|limit|quota|exhausted|429/i.test(errMessage)) {
    durationMs = 10 * 60_000;
  }
  cfCooldownUntil.set(fingerprint, Date.now() + durationMs);
}

function isCredentialQuotaOrAuthError(status: number, message: string): boolean {
  return (
    status === 401 ||
    status === 403 ||
    status === 429 ||
    /429|401|403|quota|neuron|limit|rate|exhausted|unauthorized|authentication/i.test(
      message
    )
  );
}

function getModelCandidates(preferred?: string): string[] {
  const envModel = process.env.CLOUDFLARE_IMAGE_MODEL?.trim();
  const candidates = [
    preferred && preferred !== "auto" ? preferred : undefined,
    envModel,
    DEFAULT_CLOUDFLARE_IMAGE_MODEL,
    "@cf/bytedance/stable-diffusion-xl-lightning",
    "@cf/leonardo/lucid-origin",
    "@cf/stabilityai/stable-diffusion-xl-base-1.0",
  ].filter((m): m is string => Boolean(m));
  return [...new Set(candidates)];
}

/**
 * Cleans Gemini-style negative instruction phrases from image prompts so diffusion
 * models (like FLUX.1 Schnell) don't accidentally render the words "text" or "letters".
 */
export function buildCloudflareImagePrompt(params: {
  toolName: string;
  imagePrompt: string;
  customPrompt?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
}): string {
  const base = (params.customPrompt?.trim() || params.imagePrompt || "").trim();
  const cleaned = base
    .replace(
      /\b(strictly\s+)?no\s+(?:random\s+|garbled\s+)?(text|letters|words|numbers|watermarks|logos|ui\s+labels|captions|chyrons|clich[eé]s)\b[.,;:]*/gi,
      ""
    )
    .replace(/\bwithout\s+(any\s+)?(text|words|letters|watermarks|logos)\b[.,;:]*/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  const subject =
    cleaned ||
    `Editorial journalism visual representing the exact news event: ${params.toolName}`;

  const categoryStyle =
    params.newsCategory === "financial-news"
      ? "Editorial financial & market photography style, crisp studio lighting, natural realistic textures fitting the exact stock, crypto, or forex subject, high detail, pure visual scene."
      : params.newsCategory === "usa-uk-news"
        ? "Dignified editorial news illustration and photojournalistic realism depicting the exact person, landmark, or policy story, balanced lighting, crisp depth of field, pure visual scene."
        : "Modern editorial technology journalism visual, crisp realistic studio lighting, authentic representation of the exact company, leader, or innovation, high detail, pure visual scene.";

  return [subject, categoryStyle].join(" ");
}

function buildModelRequestBody(model: string, prompt: string): Record<string, unknown> {
  if (model.includes("stable-diffusion-xl-lightning")) {
    return {
      prompt,
      negative_prompt:
        "text, letters, words, watermark, signature, logo, blurry, low quality, distorted",
      width: 1024,
      height: 576,
      num_steps: 4,
    };
  }
  if (model.includes("lucid-origin")) {
    return {
      prompt,
      width: 1280,
      height: 720,
      num_steps: 20,
      guidance: 4.5,
    };
  }
  if (model.includes("stable-diffusion-xl")) {
    return {
      prompt,
      negative_prompt:
        "text, letters, words, watermark, signature, logo, blurry, low quality, distorted",
      width: 1024,
      height: 576,
      num_steps: 20,
    };
  }
  // @cf/black-forest-labs/flux-1-schnell is distilled for 4 steps (saves ~33% neurons vs 6 steps)
  return {
    prompt,
    steps: 4,
  };
}

export interface CloudflareImageResult {
  buffer: Buffer;
  mimeType: string;
  model: string;
  credentialLabel: string;
}

/**
 * Generates an editorial featured image using Cloudflare Workers AI,
 * automatically rotating across up to 10+ saved Cloudflare accounts/tokens
 * if any credential hits its daily 10,000-neuron free limit or rate limit.
 */
export async function generateCloudflareFeaturedImage(params: {
  toolName: string;
  imagePrompt: string;
  customPrompt?: string;
  newsCategory?: NewsCategory;
  newsSubcategory?: string;
  timeoutMs?: number;
}): Promise<CloudflareImageResult> {
  const allCreds = await getAllCloudflareCredentials();
  if (allCreds.length === 0) {
    throw new Error(
      "No Cloudflare Workers AI credentials configured. Add your Account ID & API Token in the API menu."
    );
  }

  const orderedCreds = getOrderedCloudflareCredentials(allCreds);
  const prompt = buildCloudflareImagePrompt(params);
  const deadlineMs = Date.now() + Math.max(6_000, params.timeoutMs ?? 24_000);
  let lastError = "Cloudflare Workers AI image generation failed.";

  for (const cred of orderedCreds) {
    const models = getModelCandidates(cred.preferredModel);

    for (const model of models) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 1_500) {
        break;
      }

      const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        cred.accountId
      )}/ai/run/${model}`;

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cred.apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(buildModelRequestBody(model, prompt)),
          signal: AbortSignal.timeout(Math.min(16_000, remainingMs)),
        });

        const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";

        if (!res.ok) {
          const errPayload = await res.text().catch(() => "");
          let errMsg = `HTTP ${res.status}`;
          try {
            const parsed = JSON.parse(errPayload) as {
              errors?: Array<{ message?: string; code?: number }>;
            };
            if (parsed.errors?.[0]?.message) {
              errMsg = `${parsed.errors[0].message} (${res.status})`;
            }
          } catch {
            if (errPayload) errMsg = `${errPayload.slice(0, 180)} (${res.status})`;
          }

          lastError = `[${cred.label} / ${model}] ${errMsg}`;
          if (isCredentialQuotaOrAuthError(res.status, errMsg)) {
            markCloudflareCooldown(cred, errMsg);
            break; // Shift immediately to next Cloudflare account/token
          }
          continue; // Try fallback model on this credential
        }

        // Case 1: Binary image stream (e.g. SDXL PNG)
        if (contentType.startsWith("image/")) {
          const arrayBuf = await res.arrayBuffer();
          const buffer = Buffer.from(arrayBuf);
          if (buffer.byteLength > 0) {
            return {
              buffer,
              mimeType: contentType.split(";")[0] || "image/png",
              model,
              credentialLabel: cred.label,
            };
          }
        }

        // Case 2: JSON { success: true, result: { image: "<base64>" } } (FLUX / Lucid)
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          errors?: Array<{ message?: string }>;
          result?: { image?: string } | string;
        } | null;

        const base64Image =
          typeof json?.result === "string"
            ? json.result
            : json?.result?.image;

        if (base64Image && typeof base64Image === "string") {
          const cleanBase64 = base64Image.replace(/^data:image\/[a-z+]+;base64,/i, "");
          const buffer = Buffer.from(cleanBase64, "base64");
          if (buffer.byteLength > 0) {
            // Detect JPEG vs PNG magic bytes
            const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
            return {
              buffer,
              mimeType: isJpeg ? "image/jpeg" : "image/png",
              model,
              credentialLabel: cred.label,
            };
          }
        }

        const jsonErr =
          json?.errors?.[0]?.message ?? "Cloudflare returned an empty image payload.";
        lastError = `[${cred.label} / ${model}] ${jsonErr}`;
      } catch (err) {
        lastError = `[${cred.label} / ${model}] ${
          err instanceof Error ? err.message : String(err)
        }`;
      }
    }
  }

  const countNote =
    allCreds.length > 1 ? ` (tried all ${allCreds.length} Cloudflare accounts)` : "";
  throw new Error(`Cloudflare Workers AI image generation failed${countNote}: ${lastError}`);
}

/**
 * Verifies a Cloudflare Account ID + API Token cleanly without spending inference neurons.
 */
export async function testCloudflareCredential(params: {
  accountId: string;
  apiToken: string;
}): Promise<{ ok: boolean; message: string }> {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    params.accountId.trim()
  )}/ai/models/search?per_page=1`;

  const res = await fetch(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${params.apiToken.trim()}`,
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (res.ok) {
    return { ok: true, message: "Cloudflare Workers AI token is valid and active." };
  }

  const payload = (await res.json().catch(() => null)) as {
    errors?: Array<{ message?: string; code?: number }>;
  } | null;
  const errMsg = payload?.errors?.[0]?.message || `HTTP ${res.status}`;
  return {
    ok: false,
    message: `Cloudflare verification failed (${res.status}): ${errMsg}`,
  };
}
