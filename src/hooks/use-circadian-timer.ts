'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

export type CircadianFocusLevel = 'normal' | 'warning' | 'limit';

export interface CircadianTimerState {
  totalSeconds: number;
  screenTimeFormatted: string;
  focusLevel: CircadianFocusLevel;
  focusBadgeLabel: string;
  isTabActive: boolean;
}

// Batas paparan layar harian (menit) — sumber tunggal bagi badge & label kartu
export const SCREEN_TIME_LIMIT_MINUTES = 240;

const STORAGE_PREFIX = 'nomadic_screentime_';

export function getTodayStorageKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${STORAGE_PREFIX}${y}-${m}-${d}`;
}

export function formatSecondsToScreenTime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}j ${String(minutes).padStart(2, '0')}m`;
}

export function evaluateFocusLevel(
  sessionSeconds: number,
  dailySeconds: number = sessionSeconds
): {
  focusLevel: CircadianFocusLevel;
  focusBadgeLabel: string;
} {
  const dailyMinutes = Math.floor(dailySeconds / 60);
  const sessionMinutes = Math.floor(sessionSeconds / 60);

  if (dailyMinutes >= SCREEN_TIME_LIMIT_MINUTES) {
    return {
      focusLevel: 'limit',
      focusBadgeLabel: 'Batas Tercapai',
    };
  }
  if (sessionMinutes >= 120) {
    return {
      focusLevel: 'warning',
      focusBadgeLabel: 'Perlu Jeda',
    };
  }
  return {
    focusLevel: 'normal',
    focusBadgeLabel: 'Fokus Sehat',
  };
}

export interface CircadianTimerState {
  totalSeconds: number;
  sessionSeconds: number;
  screenTimeFormatted: string;
  focusLevel: CircadianFocusLevel;
  focusBadgeLabel: string;
  isTabActive: boolean;
  lastBreakFormatted: string | null;
  recordBreakCompleted: () => void;
  resetAllForTesting: () => void;
}

const SESSION_STORAGE_PREFIX = 'nomadic_session_screentime_';
const LAST_BREAK_PREFIX = 'nomadic_last_break_';

export function getSessionStorageKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${SESSION_STORAGE_PREFIX}${y}-${m}-${d}`;
}

export function getLastBreakStorageKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${LAST_BREAK_PREFIX}${y}-${m}-${d}`;
}

/**
 * Client Component Leaf Hook for Active Screen Time Tracking.
 * - Tracks foreground active daily time and continuous unbroken session time.
 * - Auto-pauses when tab is inactive, minimized, or screen locked (0% idle CPU).
 * - Persists to localStorage and automatically resets each midnight.
 * - Recalibrates session on break completion (empathic & discipline reinforcement).
 */
export function useCircadianTimer(initialBaseSeconds: number = 0): CircadianTimerState {
  // All three states initialize to the SSR-safe default so the server's HTML
  // matches the client's first render byte-for-byte. The persisted localStorage
  // values are applied in the hydration effect below — reading them here (in
  // the useState initializer) would make the client's first paint differ from
  // the server HTML and React would log a hydration mismatch on every reload
  // for anyone with accumulated screen time.
  const [totalSeconds, setTotalSeconds] = useState<number>(initialBaseSeconds);
  const [sessionSeconds, setSessionSeconds] = useState<number>(initialBaseSeconds);
  const [lastBreakFormatted, setLastBreakFormatted] = useState<string | null>(null);
  const [isTabActive, setIsTabActive] = useState<boolean>(true);

  // Hydrate persisted values AFTER mount so the first client render matches
  // the server (initialBaseSeconds / null). localStorage is only reachable in
  // the browser anyway; the typeof window guard keeps it a no-op on the server.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedTotal = localStorage.getItem(getTodayStorageKey());
      if (savedTotal !== null) {
        const parsed = parseInt(savedTotal, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) setTotalSeconds(parsed);
      }
      const savedSession = localStorage.getItem(getSessionStorageKey());
      if (savedSession !== null) {
        const parsed = parseInt(savedSession, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) setSessionSeconds(parsed);
      }
      const savedBreak = localStorage.getItem(getLastBreakStorageKey());
      if (savedBreak) {
        const date = new Date(parseInt(savedBreak, 10));
        if (!Number.isNaN(date.getTime())) {
          setLastBreakFormatted(
            date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          );
        }
      }
    } catch {
      // Ignore localStorage errors (private browsing / quota)
    }
  }, []);

  const totalSecondsRef = useRef<number>(totalSeconds);
  totalSecondsRef.current = totalSeconds;
  const sessionSecondsRef = useRef<number>(sessionSeconds);
  sessionSecondsRef.current = sessionSeconds;

  // Persist to localStorage on update
  const saveToStorage = useCallback((dailySec: number, sessSec: number) => {
    if (typeof window === 'undefined') return;
    try {
      const dailyKey = getTodayStorageKey();
      const sessionKey = getSessionStorageKey();
      localStorage.setItem(dailyKey, String(dailySec));
      localStorage.setItem(sessionKey, String(sessSec));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const recordBreakCompleted = useCallback(() => {
    setSessionSeconds(0);
    sessionSecondsRef.current = 0;
    const now = Date.now();
    const formatted = new Date(now).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    setLastBreakFormatted(formatted);

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(getSessionStorageKey(), '0');
        localStorage.setItem(getLastBreakStorageKey(), String(now));
      } catch {
        // Ignore quota errors
      }
    }
  }, []);

  const resetAllForTesting = useCallback(() => {
    setTotalSeconds(0);
    setSessionSeconds(0);
    totalSecondsRef.current = 0;
    sessionSecondsRef.current = 0;
    setLastBreakFormatted(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(getTodayStorageKey());
        localStorage.removeItem(getSessionStorageKey());
        localStorage.removeItem(getLastBreakStorageKey());
      } catch {
        // Ignore quota errors
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let isVisible = document.visibilityState === 'visible';
    let isFocused = document.hasFocus ? document.hasFocus() : true;

    const updateActiveState = () => {
      const active = isVisible && isFocused;
      setIsTabActive(active);
    };

    const handleVisibilityChange = () => {
      isVisible = document.visibilityState === 'visible';
      updateActiveState();
    };

    const handleFocus = () => {
      isFocused = true;
      updateActiveState();
    };

    const handleBlur = () => {
      isFocused = false;
      updateActiveState();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);

    // 1-second accurate tick while tab is actively in the foreground
    const interval = setInterval(() => {
      if (isVisible && isFocused) {
        setTotalSeconds((prevDaily) => {
          const nextDaily = prevDaily + 1;
          setSessionSeconds((prevSess) => {
            const nextSess = prevSess + 1;
            // Save to storage periodically
            if (nextDaily % 10 === 0) {
              saveToStorage(nextDaily, nextSess);
            }
            return nextSess;
          });
          return nextDaily;
        });
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      // Final flush
      saveToStorage(totalSecondsRef.current, sessionSecondsRef.current);
    };
  }, [saveToStorage]);

  const { focusLevel, focusBadgeLabel } = evaluateFocusLevel(sessionSeconds, totalSeconds);
  const screenTimeFormatted = formatSecondsToScreenTime(totalSeconds);

  return {
    totalSeconds,
    sessionSeconds,
    screenTimeFormatted,
    focusLevel,
    focusBadgeLabel,
    isTabActive,
    lastBreakFormatted,
    recordBreakCompleted,
    resetAllForTesting,
  };
}

