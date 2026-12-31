import { NextResponse } from "next/server";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import {
  deleteTelegramChannel,
  getTelegramChannel,
  saveTelegramChannel,
} from "@/lib/storage";
import { verifyTelegramChannel } from "@/lib/telegram";
import type { TelegramChannelPublic, TelegramChannelStored } from "@/lib/types";
import { connectTelegramSchema } from "@/lib/validation";

function toPublic(channel: TelegramChannelStored): TelegramChannelPublic {
  return {
    chatId: channel.chatId,
    channelTitle: channel.channelTitle,
    channelUsername: channel.channelUsername,
    channelUrl: channel.channelUrl,
    botUsername: channel.botUsername,
    connectedAt: channel.connectedAt,
  };
}

export async function GET() {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const channel = await getTelegramChannel();
  return NextResponse.json({ channel: channel ? toPublic(channel) : null });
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

  const parsed = connectTelegramSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Telegram credentials." },
      { status: 400 }
    );
  }

  try {
    const verified = await verifyTelegramChannel({
      botToken: parsed.data.botToken,
      chatId: parsed.data.chatId,
    });

    const stored: TelegramChannelStored = {
      chatId: verified.chatId,
      channelTitle: verified.channelTitle,
      channelUsername: verified.channelUsername,
      channelUrl: verified.channelUrl,
      botUsername: verified.botUsername,
      connectedAt: new Date().toISOString(),
      botTokenEncrypted: encryptSecret(parsed.data.botToken.trim()),
    };

    await saveTelegramChannel(stored);
    return NextResponse.json({ channel: toPublic(stored) });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to verify Telegram channel connection.",
      },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  if (!(await isCurrentRequestAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await deleteTelegramChannel();
  return NextResponse.json({ disconnected: true });
}
