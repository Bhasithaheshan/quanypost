import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import { getPublicApiKeysConfig } from "@/lib/api-config";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { getSystemStatus } from "@/lib/status";
import { getBlueskyAccount, listArticles } from "@/lib/storage";
import type { BlueskyAccountPublic } from "@/lib/types";

async function DashboardLoader() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    redirect("/login");
  }

  const [initialStatus, initialArticles, storedBluesky, initialApiConfig] =
    await Promise.all([
      getSystemStatus(authenticated),
      listArticles(),
      getBlueskyAccount(),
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

  return (
    <DashboardClient
      initialStatus={initialStatus}
      initialArticles={initialArticles}
      initialBlueskyAccount={initialBlueskyAccount}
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
