"use client";

import { useEffect, useRef } from "react";
import { CheckCircle2, ExternalLink, X } from "lucide-react";
import type { SystemStatus } from "@/lib/types";

interface SetupGuideModalProps {
  open: boolean;
  status: SystemStatus | null;
  onClose: () => void;
}

export function SetupGuideModal({
  open,
  status,
  onClose,
}: SetupGuideModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="setup-guide-title"
      className="m-auto w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-0 shadow-2xl backdrop:bg-slate-900/50 dark:backdrop:bg-black/70"
    >
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
        <div>
          <h2 id="setup-guide-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
            API Keys, Blogger OAuth &amp; Vercel Setup
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            All credentials stay strictly server-side via Environment Variables.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close setup guide"
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[75dvh] overflow-y-auto px-6 py-5 space-y-5 text-sm text-slate-700 dark:text-slate-300">
        <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/50 p-4 text-xs text-blue-900 dark:text-blue-200">
          <strong>AlphaPost.io Isolation Guarantee:</strong> This dashboard only
          inserts new posts under your explicit approval with{" "}
          <code>AI News</code>, <code>Financial News</code>,{" "}
          <code>USA News</code>, or <code>UK News</code> labels on your existing{" "}
          <strong>Quant Post</strong> blog. It never modifies or deletes
          AlphaPost.io workflows or posts.
        </div>

        <SetupStep
          number={1}
          title="Google Gemini & Cloudflare Workers AI (Connect in Sidebar API Menu)"
          done={Boolean(status?.geminiConfigured && status?.cloudflareConfigured)}
        >
          <ol className="list-decimal ml-5 space-y-1 text-xs">
            <li>
              Visit{" "}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 underline inline-flex items-center gap-0.5"
              >
                Google AI Studio <ExternalLink className="h-3 w-3" />
              </a>{" "}
              and create an API key.
            </li>
            <li>
              Manage up to <strong>10 Gemini API keys</strong> and{" "}
              <strong>10 Cloudflare Workers AI accounts</strong> directly in the
              sidebar <strong>API</strong> menu, or set{" "}
              <code>GEMINI_API_KEYS</code>, <code>CLOUDFLARE_ACCOUNT_ID</code>,
              and <code>CLOUDFLARE_API_TOKEN</code> in Vercel Environment
              Variables. When one key hits a quota or daily neuron limit, the
              system shifts automatically to the next key.
            </li>
          </ol>
        </SetupStep>

        <SetupStep
          number={2}
          title="Cloudinary Image Hosting (Public HTTPS Featured Images)"
          done={Boolean(status?.cloudinaryConfigured)}
        >
          <ol className="list-decimal ml-5 space-y-1 text-xs">
            <li>
              Create a free Cloudinary account and copy your Cloud Name, API
              Key, and API Secret from the Programmable Media Dashboard.
            </li>
            <li>
              Set <code>CLOUDINARY_CLOUD_NAME</code>,{" "}
              <code>CLOUDINARY_API_KEY</code>, and{" "}
              <code>CLOUDINARY_API_SECRET</code>.
            </li>
          </ol>
        </SetupStep>

        <SetupStep
          number={3}
          title="Google Blogger API v3 & OAuth 2.0 (Existing Quant Post Blog)"
          done={Boolean(status?.bloggerConnected)}
        >
          <ol className="list-decimal ml-5 space-y-1.5 text-xs">
            <li>
              In{" "}
              <a
                href="https://console.cloud.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 underline inline-flex items-center gap-0.5"
              >
                Google Cloud Console <ExternalLink className="h-3 w-3" />
              </a>
              , enable <strong>Blogger API v3</strong>.
            </li>
            <li>
              Configure the OAuth Consent Screen (add your Google account as a
              Test User if in Testing mode) and create a{" "}
              <strong>Web Application</strong> OAuth Client ID.
            </li>
            <li>
              Add Authorized Redirect URIs:
              <div className="mt-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-2 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                http://localhost:3000/api/auth/google/callback
                <br />
                https://YOUR-VERCEL-DOMAIN.vercel.app/api/auth/google/callback
              </div>
            </li>
            <li>
              Find your existing Blog ID in your Blogger Dashboard URL (
              <code>blogger.com/blog/posts/YOUR_BLOG_ID</code>) and set{" "}
              <code>BLOGGER_BLOG_ID</code>, <code>GOOGLE_CLIENT_ID</code>, and{" "}
              <code>GOOGLE_CLIENT_SECRET</code>.
            </li>
            <li>
              Click <strong>Connect Blogger</strong> in the header to authorize
              and copy your <code>GOOGLE_REFRESH_TOKEN</code> for Vercel.
            </li>
          </ol>
        </SetupStep>

        <SetupStep
          number={4}
          title="Dashboard Security & Persistent History on Vercel"
          done={Boolean(
            status?.authConfigured && status?.storageBackend === "upstash-redis"
          )}
        >
          <ul className="list-disc ml-5 space-y-1 text-xs">
            <li>
              Set <code>DASHBOARD_PASSWORD</code> and{" "}
              <code>SESSION_SECRET</code> so only you can access the dashboard.
            </li>
            <li>
              Connect <strong>Upstash Redis</strong> (via Vercel Marketplace)
              and set <code>UPSTASH_REDIS_REST_URL</code> &amp;{" "}
              <code>UPSTASH_REDIS_REST_TOKEN</code> so Article History &amp;
              Drafts persist permanently across serverless deployments.
            </li>
          </ul>
        </SetupStep>
      </div>

      <div className="border-t border-slate-200 dark:border-slate-800 px-6 py-4 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
        >
          Got It
        </button>
      </div>
    </dialog>
  );
}

function SetupStep({
  number,
  title,
  done,
  children,
}: {
  number: number;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
          {number}. {title}
        </h3>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            done
              ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
          }`}
        >
          {done && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
          {done ? "Ready" : "Pending"}
        </span>
      </div>
      {children}
    </div>
  );
}
