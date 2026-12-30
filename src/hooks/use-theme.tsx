"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import {
  DEFAULT_MODE,
  DEFAULT_THEME,
  MODE_STORAGE_KEY,
  STORAGE_KEY,
  isMode,
  isThemeId,
  type Mode,
  type ThemeId,
} from "@/lib/themes";

/**
 * ThemeProvider — wraps the whole app, owns the two theming axes:
 *   • `theme` — the accent color (`data-theme` on <html>)
 *   • `mode`  — light / dark (`data-mode` on <html>)
 * The two are independent, so any accent renders in either mode.
 *
 * The boot script in `src/app/layout.tsx` has already applied both
 * `data-theme` and `data-mode` before React hydrates, so by the time
 * this Provider mounts the page is already painted correctly. The
 * Provider therefore initializes to the SSR defaults and adopts the
 * boot-script values in a post-mount effect — reading them in the
 * useState initializer would diverge from the server HTML on first
 * hydration for anyone whose saved choice differs from the defaults.
 *
 * Persistence is localStorage only (device-scoped). A future
 * follow-up could mirror to `profiles.preferences` for cross-device
 * sync, but a per-device choice is also defensible — your phone may
 * deserve a different theme than your laptop.
 */

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (next: ThemeId) => void;
  mode: Mode;
  systemMode: boolean;
  setMode: (next: Mode | "system") => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialTheme(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME;
  // Whatever the boot script applied is the truth. Fall back to
  // localStorage / default if for some reason the attribute is missing
  // (e.g. someone bypassed the boot script in a custom layout).
  const fromAttr = document.documentElement.dataset.theme;
  if (isThemeId(fromAttr)) return fromAttr;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isThemeId(stored)) return stored;
  } catch {
    // localStorage can throw in private-browsing / sandboxed contexts.
  }
  return DEFAULT_THEME;
}

function readInitialMode(): Mode {
  if (typeof window === "undefined") return DEFAULT_MODE;
  const fromAttr = document.documentElement.dataset.mode;
  if (isMode(fromAttr)) return fromAttr;
  try {
    const stored = localStorage.getItem(MODE_STORAGE_KEY);
    if (isMode(stored)) return stored;
  } catch {
    // localStorage can throw in private-browsing / sandboxed contexts.
  }
  return DEFAULT_MODE;
}

function applyMode(mode: Mode) {
  document.documentElement.dataset.mode = mode;
  document.documentElement.classList.toggle("dark", mode === "dark");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Initialize to the SSR defaults so the server's HTML matches the client's
  // first render byte-for-byte. The boot script in layout.tsx has already
  // applied the user's real `data-theme` / `data-mode` to <html> before React
  // hydrates, so the page paints correctly without React state doing anything.
  //
  // Reading those attributes in the useState initializer (the old approach)
  // made the client's first render diverge from the server HTML whenever the
  // user's saved theme/mode differed from the defaults — a hydration mismatch
  // surfacing in every consumer (ModeToggle icon, settings panels). Adopting
  // them in a post-mount effect instead keeps hydration warning-free and lets
  // the React UI catch up to what the boot script already painted.
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [mode, setModeState] = useState<Mode>(DEFAULT_MODE);
  const [systemMode, setSystemMode] = useState(false);

  // Adopt what the boot script applied (falling back to localStorage, then
  // the defaults) once, after mount. This is what the React UI controls read.
  useEffect(() => {
    const resolvedTheme = readInitialTheme();
    if (resolvedTheme !== theme) setThemeState(resolvedTheme);
    const resolvedMode = readInitialMode();
    setSystemMode(document.documentElement.dataset.systemMode === "true");
    if (resolvedMode !== mode) setModeState(resolvedMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTheme = useCallback((next: ThemeId) => {
    setThemeState(next);
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = next;
    }
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Same private-browsing edge case as above; the in-memory state
      // still updates so the current tab works for the session.
    }
  }, []);

  const adoptMode = useCallback((next: Mode | "system") => {
    setSystemMode(next === "system");
    document.documentElement.dataset.systemMode = String(next === "system");
    const resolved = next === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
      : next;
    setModeState(resolved);
    applyMode(resolved);
  }, []);

  useEffect(() => {
    if (!systemMode) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => adoptMode("system");
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [adoptMode, systemMode]);

  const setMode = useCallback((next: Mode | "system") => {
    adoptMode(next);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Same private-browsing edge case as above.
    }
  }, [adoptMode]);

  const toggleMode = useCallback(() => {
    setMode(mode === "dark" ? "light" : "dark");
  }, [mode, setMode]);

  // Sync from other tabs — change theme or mode in tab A, tab B
  // catches up without a refresh.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEY) {
        if (isThemeId(e.newValue) && e.newValue !== theme) {
          setThemeState(e.newValue);
          document.documentElement.dataset.theme = e.newValue;
        }
        return;
      }
      if (e.key === MODE_STORAGE_KEY) {
        if (isMode(e.newValue) || e.newValue === "system") adoptMode(e.newValue);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [theme, adoptMode]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, mode, systemMode, setMode, toggleMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    // Fallback for components rendered outside the provider — return
    // no-op setters so callers don't crash. The boot script still
    // applied the right CSS attributes, so visually the page is fine.
    return {
      theme: DEFAULT_THEME,
      setTheme: () => {},
      mode: DEFAULT_MODE,
      systemMode: false,
      setMode: () => {},
      toggleMode: () => {},
    };
  }
  return ctx;
}
