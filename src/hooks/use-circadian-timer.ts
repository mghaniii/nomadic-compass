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

  if (dailyMinutes >= 240) {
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
  const [totalSeconds, setTotalSeconds] = useState<number>(() => {
    if (typeof window === 'undefined') return initialBaseSeconds;
    try {
      const key = getTodayStorageKey();
      const saved = localStorage.getItem(key);
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // Ignore localStorage errors
    }
    return initialBaseSeconds;
  });

  const [sessionSeconds, setSessionSeconds] = useState<number>(() => {
    if (typeof window === 'undefined') return initialBaseSeconds;
    try {
      const key = getSessionStorageKey();
      const saved = localStorage.getItem(key);
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // Ignore localStorage errors
    }
    return initialBaseSeconds;
  });

  const [lastBreakFormatted, setLastBreakFormatted] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const key = getLastBreakStorageKey();
      const saved = localStorage.getItem(key);
      if (saved) {
        const date = new Date(parseInt(saved, 10));
        if (!Number.isNaN(date.getTime())) {
          return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        }
      }
    } catch {
      // Ignore localStorage errors
    }
    return null;
  });

  const [isTabActive, setIsTabActive] = useState<boolean>(true);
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

