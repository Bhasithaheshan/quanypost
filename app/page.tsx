import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import { getPublicApiKeysConfig } from "@/lib/api-config";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { getSystemStatus } from "@/lib/status";
import {
  getBlueskyAccount,
  getFacebookPage,
  getMastodonAccount,
  getTelegramChannel,
  listArticles,
} from "@/lib/storage";
import type {
  BlueskyAccountPublic,
  FacebookPagePublic,
  MastodonAccountPublic,
  TelegramChannelPublic,
} from "@/lib/types";

async function DashboardLoader() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    redirect("/login");
  }

  const [
    initialStatus,
    initialArticles,
    storedBluesky,
    storedMastodon,
    storedFacebook,
    storedTelegram,
    initialApiConfig,
  ] = await Promise.all([
    getSystemStatus(authenticated),
    listArticles(),
    getBlueskyAccount(),
    getMastodonAccount(),
    getFacebookPage(),
    getTelegramChannel(),
    getPublicApiKeysConfig(),
  ]);

  const initialBlueskyAccount: BlueskyAccountPublic | null = storedBluesky
    ? {
        handle: storedBluesky.handle,
        did: storedBluesky.did,
        displayName: storedBluesky.displayName,
        pdsUrl: storedBluesky.pdsUrl,
        connectedAt: storedBluesky.connectedAt,
      }
    : null;

  const initialMastodonAccount: MastodonAccountPublic | null = storedMastodon
    ? {
        instanceUrl: storedMastodon.instanceUrl,
        accountId: storedMastodon.accountId,
        username: storedMastodon.username,
        acct: storedMastodon.acct,
        displayName: storedMastodon.displayName,
        profileUrl: storedMastodon.profileUrl,
        connectedAt: storedMastodon.connectedAt,
      }
    : null;

  const initialFacebookPage: FacebookPagePublic | null = storedFacebook
    ? {
        pageId: storedFacebook.pageId,
        pageName: storedFacebook.pageName,
        username: storedFacebook.username,
        pageUrl: storedFacebook.pageUrl,
        connectedAt: storedFacebook.connectedAt,
      }
    : null;

  const initialTelegramChannel: TelegramChannelPublic | null = storedTelegram
    ? {
        chatId: storedTelegram.chatId,
        channelTitle: storedTelegram.channelTitle,
        channelUsername: storedTelegram.channelUsername,
        channelUrl: storedTelegram.channelUrl,
        botUsername: storedTelegram.botUsername,
        connectedAt: storedTelegram.connectedAt,
      }
    : null;

  return (
    <DashboardClient
      initialStatus={initialStatus}
      initialArticles={initialArticles}
      initialBlueskyAccount={initialBlueskyAccount}
      initialMastodonAccount={initialMastodonAccount}
      initialFacebookPage={initialFacebookPage}
      initialTelegramChannel={initialTelegramChannel}
      initialApiConfig={initialApiConfig}
    />
  );
}

function DashboardSkeleton() {
  return (
    <div className="min-h-dvh bg-white dark:bg-slate-950 px-4 sm:px-6 lg:px-8 py-8">
      <div className="mx-auto max-w-7xl space-y-6 animate-pulse">
        <div className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 h-96 rounded-2xl bg-slate-100 dark:bg-slate-800" />
          <div className="lg:col-span-7 h-96 rounded-2xl bg-slate-100 dark:bg-slate-800" />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardLoader />
    </Suspense>
  );
}
