import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { verifyMastodonCredentials } from "@/lib/mastodon";
import {
  deleteMastodonAccount,
  getMastodonAccount,
  saveMastodonAccount,
} from "@/lib/storage";
import type { MastodonAccountPublic, MastodonAccountStored } from "@/lib/types";
import { connectMastodonSchema } from "@/lib/validation";

function toPublic(account: MastodonAccountStored): MastodonAccountPublic {
  return {
    instanceUrl: account.instanceUrl,
    accountId: account.accountId,
    username: account.username,
    acct: account.acct,
    displayName: account.displayName,
    profileUrl: account.profileUrl,
    connectedAt: account.connectedAt,
  };
}

export async function GET() {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const account = await getMastodonAccount();
  return NextResponse.json({ account: account ? toPublic(account) : null });
}

export async function POST(request: Request) {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = connectMastodonSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Mastodon credentials." },
      { status: 400 }
    );
  }

  try {
    const verified = await verifyMastodonCredentials({
      instanceUrl: parsed.data.instanceUrl,
      accessToken: parsed.data.accessToken,
    });

    const stored: MastodonAccountStored = {
      instanceUrl: verified.instanceUrl,
      accountId: verified.id,
      username: verified.username,
      acct: verified.acct,
      displayName: verified.displayName,
      profileUrl: verified.profileUrl,
      connectedAt: new Date().toISOString(),
      accessTokenEncrypted: encryptSecret(parsed.data.accessToken.trim()),
    };

    await saveMastodonAccount(stored);
    return NextResponse.json({ account: toPublic(stored) });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to verify Mastodon credentials.",
      },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await deleteMastodonAccount();
  return NextResponse.json({ disconnected: true });
}
