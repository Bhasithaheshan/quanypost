import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import { isCurrentRequestAuthenticated } from "@/lib/auth";
import { getSystemStatus } from "@/lib/status";
import { listArticles } from "@/lib/storage";

async function DashboardLoader() {
  const authenticated = await isCurrentRequestAuthenticated();
  if (!authenticated) {
    redirect("/login");
  }

  const [initialStatus, initialArticles] = await Promise.all([
    getSystemStatus(authenticated),
    listArticles(),
  ]);

  return (
    <DashboardClient
      initialStatus={initialStatus}
      initialArticles={initialArticles}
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
