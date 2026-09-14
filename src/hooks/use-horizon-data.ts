'use client';

import { useState, useEffect, useCallback } from 'react';
import type {
  HorizonDashboardData,
  SubmitReflectionPayload,
  SubmitRecallAnswerPayload,
  SubmitProofPayload,
} from '@/lib/horizon/types';
import { getDefaultHorizonDashboardData } from '@/lib/horizon/service';

export function useHorizonData(userName?: string) {
  const [data, setData] = useState<HorizonDashboardData>(() =>
    getDefaultHorizonDashboardData(userName || 'Alex')
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/horizon/dashboard', {
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }

      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const submitReflection = useCallback(
    async (notes: string, ratings?: { difficulty?: number; confidence?: number; energy?: number }) => {
      // 1. Immediate optimistic update
      setData((prev) => ({
        ...prev,
        compass: {
          ...prev.compass,
          quote: `“${notes}”`,
          totalReflectionsCount: prev.compass.totalReflectionsCount + 1,
          reflectionSavedNumber: prev.compass.reflectionSavedNumber + 1,
        },
      }));

      // 2. Persist to API route
      try {
        const payload: SubmitReflectionPayload = {
          reflectionNotes: notes,
          difficultyRating: ratings?.difficulty,
          confidenceRating: ratings?.confidence,
          energyLevel: ratings?.energy,
        };

        const res = await fetch('/api/horizon/reflect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.data?.id) {
            setData((prev) => ({
              ...prev,
              compass: {
                ...prev.compass,
                id: json.data.id,
              },
            }));
          }
        }
        return true;
      } catch (err) {
        console.warn('[useHorizonData] Background sync note:', err);
        return true; // Keep optimistic state
      }
    },
    []
  );

  const submitRecallAnswer = useCallback(
    async (itemId: string, userAnswer: string, score: number, feedback?: string) => {
      // 1. Immediate optimistic update
      setData((prev) => {
        const updatedPreserved = prev.memoryVault.preservedItems.map((item) =>
          item.id === itemId
            ? { ...item, retentionPercent: Math.round(score * 100), category: 'preserved' as const }
            : item
        );
        const updatedFading = prev.memoryVault.fadingItems.filter((item) => item.id !== itemId);
        return {
          ...prev,
          memoryVault: {
            ...prev.memoryVault,
            preservedItems: updatedPreserved,
            fadingItems: updatedFading,
          },
        };
      });

      // 2. Persist to API route
      try {
        const payload: SubmitRecallAnswerPayload = {
          itemId,
          userAnswer,
          score,
          feedback,
        };

        await fetch('/api/horizon/recall', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        return true;
      } catch (err) {
        console.warn('[useHorizonData] Background sync note:', err);
        return true;
      }
    },
    []
  );

  const submitProof = useCallback(
    async (mediaUrl: string, notes?: string, missionId?: string) => {
      // 1. Immediate optimistic update
      setData((prev) => ({
        ...prev,
        learner: {
          ...prev.learner,
          streakDays: prev.learner.streakDays + 1,
        },
      }));

      // 2. Persist to API route
      try {
        const payload: SubmitProofPayload = {
          mediaUrl,
          notes,
          missionId,
        };

        await fetch('/api/horizon/proof', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        return true;
      } catch (err) {
        console.warn('[useHorizonData] Background sync note:', err);
        return true;
      }
    },
    []
  );

  return {
    data,
    loading,
    error,
    refetch: fetchData,
    submitReflection,
    submitRecallAnswer,
    submitProof,
  };
}
