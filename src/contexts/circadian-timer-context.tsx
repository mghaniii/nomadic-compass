"use client";

import { createContext, useContext, ReactNode } from "react";
import { useCircadianTimer } from "@/hooks/use-circadian-timer";

interface CircadianTimerContextValue {
  totalSeconds: number;
  sessionSeconds: number;
  screenTimeFormatted: string;
  focusLevel: "normal" | "warning" | "limit";
  focusBadgeLabel: string;
  isTabActive: boolean;
  lastBreakFormatted: string | null;
  recordBreakCompleted: () => void;
  resetAllForTesting: () => void;
}

const CircadianTimerContext =
  createContext<CircadianTimerContextValue | undefined>(undefined);

export function useCircadianTimerContext(): CircadianTimerContextValue {
  const ctx = useContext(CircadianTimerContext);
  if (!ctx) {
    throw new Error(
      "useCircadianTimerContext must be used within a CircadianTimerProvider"
    );
  }
  return ctx;
}

export function CircadianTimerProvider({
  children,
}: {
  children: ReactNode;
}) {
  const timer = useCircadianTimer();
  return (
    <CircadianTimerContext.Provider value={timer}>
      {children}
    </CircadianTimerContext.Provider>
  );
}
