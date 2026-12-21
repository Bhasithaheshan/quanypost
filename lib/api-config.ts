import { getEnvCloudflareCredentials } from "./cloudflare-ai";
import { getEnvGeminiApiKeys } from "./gemini";
import {
  listStoredCloudflareAccounts,
  listStoredGeminiKeys,
} from "./storage";
import { MAX_DASHBOARD_API_KEYS, type ApiKeysConfigPublic } from "./types";

export async function getPublicApiKeysConfig(): Promise<ApiKeysConfigPublic> {
  const [storedGemini, storedCloudflare] = await Promise.all([
    listStoredGeminiKeys(),
    listStoredCloudflareAccounts(),
  ]);

  const envGeminiCount = getEnvGeminiApiKeys().length;
  const envCfCount = getEnvCloudflareCredentials().length;

  return {
    maxPerProvider: MAX_DASHBOARD_API_KEYS,
    geminiKeys: storedGemini.map((k) => ({
      id: k.id,
      label: k.label,
      maskedKey: k.maskedKey,
      addedAt: k.addedAt,
    })),
    envGeminiKeyCount: envGeminiCount,
    totalGeminiKeys: storedGemini.length + envGeminiCount,
    cloudflareAccounts: storedCloudflare.map((a) => ({
      id: a.id,
      label: a.label,
      accountId: a.accountId,
      maskedToken: a.maskedToken,
      model: a.model,
      addedAt: a.addedAt,
    })),
    envCloudflareCount: envCfCount,
    totalCloudflareAccounts: storedCloudflare.length + envCfCount,
  };
}
