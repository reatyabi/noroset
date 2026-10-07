"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

/** LocalStorage key shared with the pre-hydration script in `app/layout.tsx`. */
export const THEME_STORAGE_KEY = "noroset-theme";

/** Custom event fired whenever the theme class is mutated so subscribers re-render. */
const THEME_CHANGE_EVENT = "noroset:themechange";

/** The `.dark` class on <html> is the single source of truth (set pre-hydration). */
function getSnapshot(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function getServerSnapshot(): Theme {
  return "light";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange);
}

/**
 * Manual dark/light theme toggle. The active `.dark` class is applied to <html>
 * (driving the `dark:` Tailwind variant + the `.dark` token block) and persisted
 * to localStorage. Uses `useSyncExternalStore` so the value stays in sync across
 * components and avoids hydration mismatch with the pre-hydration script.
 */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggleTheme = useCallback(() => {
    const next: Theme = getSnapshot() === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }, []);

  return { theme, toggleTheme };
}

