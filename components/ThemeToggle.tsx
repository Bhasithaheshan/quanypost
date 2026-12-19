"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "color-scheme";

function getSystemScheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getMetaElement(): HTMLMetaElement | null {
  return document.querySelector('meta[name="color-scheme"]');
}

function applyScheme(value: string | null) {
  const meta = getMetaElement();
  if (!meta) return;
  meta.content = value === "light" || value === "dark" ? value : "light dark";
}

export function ThemeToggle() {
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        applyScheme(event.newValue);
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  function handleToggle() {
    const meta = getMetaElement();
    const currentMeta = meta?.content;
    const systemScheme = getSystemScheme();
    const renderedScheme: "light" | "dark" =
      currentMeta === "light" || currentMeta === "dark"
        ? currentMeta
        : systemScheme;

    const target: "light" | "dark" =
      renderedScheme === "dark" ? "light" : "dark";

    try {
      if (target === systemScheme) {
        localStorage.removeItem(STORAGE_KEY);
        applyScheme(null);
      } else {
        localStorage.setItem(STORAGE_KEY, target);
        applyScheme(target);
      }
    } catch {
      // Apply in-memory even if storage is blocked
      applyScheme(target === systemScheme ? null : target);
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      title="Toggle light or dark theme"
      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
    >
      {/* Rendered in Dark Mode -> offer Light Mode */}
      <span className="theme-show-when-dark items-center gap-1.5">
        <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
        <span className="sr-only">Switch to light theme</span>
      </span>

      {/* Rendered in Light Mode -> offer Dark Mode */}
      <span className="theme-show-when-light items-center gap-1.5">
        <Moon className="h-4 w-4 text-slate-600" aria-hidden="true" />
        <span className="sr-only">Switch to dark theme</span>
      </span>
    </button>
  );
}
