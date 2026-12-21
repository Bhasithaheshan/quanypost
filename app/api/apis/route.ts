import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPublicApiKeysConfig } from "@/lib/api-config";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import {
  clearCloudflareCooldowns,
  testCloudflareCredential,
} from "@/lib/cloudflare-ai";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { clearGeminiCooldowns, testGeminiApiKey } from "@/lib/gemini";
import {
  listStoredCloudflareAccounts,
  listStoredGeminiKeys,
  saveStoredCloudflareAccounts,
  saveStoredGeminiKeys,
} from "@/lib/storage";
import { MAX_DASHBOARD_API_KEYS } from "@/lib/types";
import {
  addApiCredentialSchema,
  apiCredentialActionSchema,
  maskSecret,
} from "@/lib/validation";

export async function GET() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = await getPublicApiKeysConfig();
  return NextResponse.json({ config });
}

export async function POST(request: NextRequest) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = addApiCredentialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid API credentials." },
      { status: 400 }
    );
  }

  try {
    if (parsed.data.provider === "gemini") {
      const geminiPayload = parsed.data;
      const existing = await listStoredGeminiKeys();
      if (existing.length >= MAX_DASHBOARD_API_KEYS) {
        return NextResponse.json(
          {
            error: `Maximum of ${MAX_DASHBOARD_API_KEYS} Gemini API keys reached. Remove an old key before adding a new one.`,
          },
          { status: 400 }
        );
      }

      const duplicate = existing.some((item) => {
        try {
          return decryptSecret(item.encryptedKey).trim() === geminiPayload.apiKey;
        } catch {
          return false;
        }
      });
      if (duplicate) {
        return NextResponse.json(
          { error: "This Gemini API key is already saved." },
          { status: 409 }
        );
      }

      const verify = await testGeminiApiKey(geminiPayload.apiKey);
      if (!verify.ok) {
        return NextResponse.json({ error: verify.message }, { status: 400 });
      }

      const label =
        geminiPayload.label?.trim() || `Gemini Key #${existing.length + 1}`;
      const next = [
        ...existing,
        {
          id: randomUUID(),
          label,
          maskedKey: maskSecret(geminiPayload.apiKey, 6, 4),
          encryptedKey: encryptSecret(geminiPayload.apiKey),
          addedAt: new Date().toISOString(),
        },
      ];

      await saveStoredGeminiKeys(next);
      clearGeminiCooldowns();

      const config = await getPublicApiKeysConfig();
      return NextResponse.json({ config, message: verify.message });
    }

    // Cloudflare Workers AI
    const cfPayload = parsed.data;
    const existing = await listStoredCloudflareAccounts();
    if (existing.length >= MAX_DASHBOARD_API_KEYS) {
      return NextResponse.json(
        {
          error: `Maximum of ${MAX_DASHBOARD_API_KEYS} Cloudflare Workers AI accounts reached. Remove an old entry before adding a new one.`,
        },
        { status: 400 }
      );
    }

    const duplicate = existing.some((item) => {
      try {
        return (
          item.accountId.trim() === cfPayload.accountId &&
          decryptSecret(item.encryptedToken).trim() === cfPayload.apiToken
        );
      } catch {
        return false;
      }
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "This Cloudflare Account ID and API token are already saved." },
        { status: 409 }
      );
    }

    const verify = await testCloudflareCredential({
      accountId: cfPayload.accountId,
      apiToken: cfPayload.apiToken,
    });
    if (!verify.ok) {
      return NextResponse.json({ error: verify.message }, { status: 400 });
    }

    const label =
      cfPayload.label?.trim() || `Workers AI #${existing.length + 1}`;
    const next = [
      ...existing,
      {
        id: randomUUID(),
        label,
        accountId: cfPayload.accountId,
        maskedToken: maskSecret(cfPayload.apiToken, 5, 4),
        encryptedToken: encryptSecret(cfPayload.apiToken),
        model: cfPayload.model?.trim() || undefined,
        addedAt: new Date().toISOString(),
      },
    ];

    await saveStoredCloudflareAccounts(next);
    clearCloudflareCooldowns();

    const config = await getPublicApiKeysConfig();
    return NextResponse.json({ config, message: verify.message });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save API credentials.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = apiCredentialActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid credential reference." },
      { status: 400 }
    );
  }

  if (parsed.data.provider === "gemini") {
    const stored = await listStoredGeminiKeys();
    const target = stored.find((item) => item.id === parsed.data.id);
    if (!target) {
      return NextResponse.json({ error: "Gemini key not found." }, { status: 404 });
    }
    const plain = decryptSecret(target.encryptedKey);
    const result = await testGeminiApiKey(plain);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  const stored = await listStoredCloudflareAccounts();
  const target = stored.find((item) => item.id === parsed.data.id);
  if (!target) {
    return NextResponse.json(
      { error: "Cloudflare credential not found." },
      { status: 404 }
    );
  }
  const plainToken = decryptSecret(target.encryptedToken);
  const result = await testCloudflareCredential({
    accountId: target.accountId,
    apiToken: plainToken,
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

export async function DELETE(request: NextRequest) {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  const parsed = apiCredentialActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid delete payload." },
      { status: 400 }
    );
  }

  if (parsed.data.provider === "gemini") {
    const existing = await listStoredGeminiKeys();
    const next = existing.filter((item) => item.id !== parsed.data.id);
    await saveStoredGeminiKeys(next);
    clearGeminiCooldowns();
    const config = await getPublicApiKeysConfig();
    return NextResponse.json({ config });
  }

  const existing = await listStoredCloudflareAccounts();
  const next = existing.filter((item) => item.id !== parsed.data.id);
  await saveStoredCloudflareAccounts(next);
  clearCloudflareCooldowns();
  const config = await getPublicApiKeysConfig();
  return NextResponse.json({ config });
}
