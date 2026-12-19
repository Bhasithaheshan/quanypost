import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "ai_beyond_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getDashboardPassword(): string {
  return process.env.DASHBOARD_PASSWORD?.trim() ?? "";
}

function getSigningSecret(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const password = getDashboardPassword();
  if (password) return `ai-beyond-derived-${password}`;
  return "ai-beyond-local-dev-ephemeral-secret";
}

export function isAuthConfigured(): boolean {
  return getDashboardPassword().length > 0;
}

export function isAuthEnforced(): boolean {
  // Always enforce in production; locally enforce whenever DASHBOARD_PASSWORD is configured
  return process.env.NODE_ENV === "production" || isAuthConfigured();
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

async function signPayload(payloadB64: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(getSigningSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
  return toBase64Url(new Uint8Array(signature));
}

export function verifyDashboardPassword(candidate: string): boolean {
  const expected = getDashboardPassword();
  if (!expected) return false;
  return constantTimeEqual(candidate.trim(), expected);
}

export async function createSessionToken(): Promise<string> {
  const payload = {
    sub: "ai-beyond-admin",
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);
  const signatureB64 = await signPayload(payloadB64);
  return `${payloadB64}.${signatureB64}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!isAuthEnforced()) {
    return true;
  }
  if (!token || !isAuthConfigured()) {
    return false;
  }

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const payloadB64 = token.slice(0, dotIdx);
  const signatureB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !signatureB64) return false;

  try {
    const expectedSig = await signPayload(payloadB64);
    if (!constantTimeEqual(signatureB64, expectedSig)) {
      return false;
    }

    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as {
      exp?: number;
      sub?: string;
    };
    if (parsed.sub !== "ai-beyond-admin") return false;
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) return false;
    return true;
  } catch {
    return false;
  }
}

export async function isCurrentRequestAuthenticated(): Promise<boolean> {
  if (!isAuthEnforced()) return true;
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
