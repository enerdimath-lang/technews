"use client";

import { Check } from "lucide-react";
import { useSyncExternalStore } from "react";

export const THEMES = [
  { key: "alabaster", label: "Morning Alabaster", hint: "Warm light", page: "#F8F7F4", accent: "#047857" },
  { key: "obsidian", label: "Midnight Obsidian", hint: "Dark, for night", page: "#090D16", accent: "#10B981" },
  { key: "indigo", label: "Indigo Focus", hint: "Cool light", page: "#F9FAFB", accent: "#4F46E5" },
] as const;
export type ThemeKey = (typeof THEMES)[number]["key"];

// The theme lives on <html data-theme>, set before first paint by the script in the root layout.
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};
const current = () => (document.documentElement.dataset.theme as ThemeKey | undefined) ?? "alabaster";

export function setTheme(theme: ThemeKey) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem("theme", theme);
  } catch {
    // Private browsing: the choice lasts until reload.
  }
  listeners.forEach((notify) => notify());
}

/** Three swatches. The server cannot know the saved theme, so none is marked until the page is live. */
export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const theme = useSyncExternalStore(subscribe, current, () => null);
  if (compact) {
    const index = THEMES.findIndex((t) => t.key === theme);
    const next = THEMES[(index + 1) % THEMES.length]!;
    const now = THEMES[index] ?? THEMES[0];
    return (
      <button onClick={() => setTheme(next.key)} aria-label={`Theme: ${now.label}. Switch to ${next.label}.`} title={`Theme: ${now.label}`} className="btn-icon">
        <span aria-hidden className="size-5 rounded-full border-2 border-line" style={{ background: `linear-gradient(135deg, ${now.page} 50%, ${now.accent} 50%)` }} />
      </button>
    );
  }
  return (
    <div role="radiogroup" aria-label="Colour theme" className="flex gap-1.5">
      {THEMES.map((t) => (
        <button key={t.key} role="radio" aria-checked={theme === t.key} aria-label={`${t.label}: ${t.hint}`} title={t.label} onClick={() => setTheme(t.key)}
          className="grid size-9 place-items-center rounded-lg border border-line transition-shadow aria-checked:ring-2 aria-checked:ring-accent aria-checked:ring-offset-2 aria-checked:ring-offset-surface"
          style={{ background: `linear-gradient(135deg, ${t.page} 50%, ${t.accent} 50%)` }}>
          {theme === t.key && <Check size={14} strokeWidth={3} className="rounded-full bg-white p-0.5 text-black" />}
        </button>
      ))}
    </div>
  );
}
