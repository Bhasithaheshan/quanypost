import { NextRequest, NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { createBlueskySession } from "@/lib/bluesky";
import { encryptSecret } from "@/lib/crypto";
import {
  deleteBlueskyAccount,
  getBlueskyAccount,
  saveBlueskyAccount,
} from "@/lib/storage";
import type { BlueskyAccountPublic } from "@/lib/types";
import { connectBlueskySchema } from "@/lib/validation";

function toPublicAccount(
  stored: Awaited<ReturnType<typeof getBlueskyAccount>>
): BlueskyAccountPublic | null {
  if (!stored) return null;
  return {
    handle: stored.handle,
    did: stored.did,
    displayName: stored.displayName,
    pdsUrl: stored.pdsUrl,
    connectedAt: stored.connectedAt,
  };
}

export async function GET() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const stored = await getBlueskyAccount();
  return NextResponse.json({
    connected: Boolean(stored),
    account: toPublicAccount(stored),
  });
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

  const parsed = connectBlueskySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Bluesky credentials." },
      { status: 400 }
    );
  }

  try {
    const { session, displayName, pdsUrl } = await createBlueskySession({
      handle: parsed.data.handle,
      appPassword: parsed.data.appPassword,
      pdsUrl: parsed.data.pdsUrl,
    });

    const record = {
      handle: session.handle,
      did: session.did,
      displayName,
      pdsUrl,
      connectedAt: new Date().toISOString(),
      appPasswordEncrypted: encryptSecret(parsed.data.appPassword),
    };

    await saveBlueskyAccount(record);

    return NextResponse.json({
      connected: true,
      account: toPublicAccount(record),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to connect Bluesky account.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await deleteBlueskyAccount();
  return NextResponse.json({ connected: false, account: null });
}
