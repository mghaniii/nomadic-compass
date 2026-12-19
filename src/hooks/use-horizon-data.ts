'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  HorizonDashboardData,
  SubmitReflectionPayload,
  SubmitRecallAnswerPayload,
  SubmitProofPayload,
} from '@/lib/horizon/types';
import { getDefaultHorizonDashboardData, isMetadataOnlyReflection, isZenQuizReflection } from '@/lib/horizon/service';
import { createClient } from '@/lib/supabase/client';

const HORIZON_CACHE_KEY = 'nomadic_horizon_dashboard_cache_v1';

export function useHorizonData(userName?: string) {
  const [data, setData] = useState<HorizonDashboardData>(() =>
    getDefaultHorizonDashboardData(userName || 'Pembelajar')
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const isFetchingRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 0. Stale-While-Revalidate: hydrate instantly from local memory on reload
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const cachedRaw = localStorage.getItem(HORIZON_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached?.compass && cached?.manifestation) {
          setData(cached);
          setIsInitialLoading(false);
        }
      }
    } catch {
      // ignore parse issues
    }
  }, []);

  const fetchData = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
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
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(HORIZON_CACHE_KEY, JSON.stringify(json.data));
          } catch {
            // ignore storage quota
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data');
    } finally {
      setLoading(false);
      setIsInitialLoading(false);
      isFetchingRef.current = false;
    }
  }, []);

  const debouncedFetch = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      fetchData();
    }, 300);
  }, [fetchData]);

  useEffect(() => {
    fetchData();

    // 1. Listen to window focus and tab visibility for instant zero-latency cross-page sync
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        debouncedFetch();
      }
    };
    const onFocus = () => {
      debouncedFetch();
    };
    const onHorizonRefresh = () => {
      debouncedFetch();
    };

    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('focus', onFocus);
      window.addEventListener('horizon-refresh', onHorizonRefresh);
    }

    // 2. Supabase Realtime Postgres Changes for live updates from WhatsApp Webhook & Background Workers
    let channel: any = null;
    try {
      const supabase = createClient();
      channel = supabase
        .channel('horizon-realtime-dashboard')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'topics' },
          () => debouncedFetch()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'module_evaluations' },
          () => debouncedFetch()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'proof_attempts' },
          () => debouncedFetch()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'reflections' },
          () => debouncedFetch()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'whatsapp_identities' },
          () => debouncedFetch()
        )
        .subscribe();
    } catch {
      // graceful fallback if realtime client is not configured
    }

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (typeof window !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('horizon-refresh', onHorizonRefresh);
      }
      if (channel) {
        try {
          channel.unsubscribe();
          const supabase = createClient();
          supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [fetchData]);

  const submitReflection = useCallback(
    async (
      notes: string,
      ratings?: { difficulty?: number; confidence?: number; energy?: number },
      frictionState?: 'Tenang' | 'Lelah' | 'Overwhelmed' | 'Stuck'
    ) => {
      const selectedFriction = frictionState || 'Tenang';
      const energy = ratings?.energy ?? 4;
      const isReady = !(selectedFriction === 'Lelah' || selectedFriction === 'Overwhelmed' || energy <= 2);
      const conditionLabel =
        selectedFriction === 'Lelah' || energy <= 2
          ? 'Kondisi: Butuh Rekalibrasi'
          : selectedFriction === 'Overwhelmed'
          ? 'Kondisi: Kejenuhan Kognitif'
          : selectedFriction === 'Stuck'
          ? 'Kondisi: Butuh Penyelarasan Nalar'
          : 'Kondisi: Tenang & Fokus';

      // 1. Immediate optimistic update
      // Note dari tombol "Selesaikan Refleksi" hanya mencatat metadata kondisi —
      // tidak boleh menimpa quote Cakrawala Batin.
      const isSystemNote = isZenQuizReflection(notes) || isMetadataOnlyReflection(notes);
      setData((prev) => ({
        ...prev,
        compass: {
          ...prev.compass,
          ...(isSystemNote ? {} : { quote: `“${notes}”` }),
          totalReflectionsCount: prev.compass.totalReflectionsCount + 1,
          reflectionSavedNumber: prev.compass.reflectionSavedNumber + 1,
        },
        mentalStatus: {
          conditionLabel,
          frictionState: selectedFriction,
          energyLevel: energy,
          isReadyForAction: isReady,
          lastReflectedAt: new Date().toISOString(),
        },
        manifestation: {
          ...prev.manifestation,
          stages: prev.manifestation.stages.map((stage) => {
            if (stage.id === 'stage-2') {
              return { ...stage, isCompleted: true, statusLabel: 'Tersimpan' };
            }
            if (stage.id === 'stage-3' && isReady) {
              return { ...stage, isActive: true, statusLabel: 'Siap Praktik' };
            }
            return stage;
          }),
        },
      }));

      // 2. Persist to API route
      try {
        const payload: SubmitReflectionPayload = {
          reflectionNotes: notes,
          difficultyRating: ratings?.difficulty,
          confidenceRating: ratings?.confidence,
          energyLevel: ratings?.energy,
          frictionState: selectedFriction,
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
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('horizon-refresh'));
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
      const passed = score >= 0.70;
      const retentionPercent = passed
        ? Math.max(85, Math.round(score * 100))
        : Math.round(score * 100);

      // 1. Immediate optimistic update
      setData((prev) => {
        const itemInFading = prev.memoryVault.fadingItems.find((item) => item.id === itemId);
        const itemInPreserved = prev.memoryVault.preservedItems.find((item) => item.id === itemId);
        const baseItem = itemInFading || itemInPreserved || {
          id: itemId,
          conceptTitle: "Konsep Inti Teruji",
          retentionPercent,
          category: passed ? ("preserved" as const) : ("fading" as const),
        };

        const updatedItem = {
          ...baseItem,
          retentionPercent,
          category: passed ? ("preserved" as const) : ("fading" as const),
        };

        let updatedPreserved = [...prev.memoryVault.preservedItems];
        let updatedFading = [...prev.memoryVault.fadingItems];

        if (passed) {
          updatedFading = updatedFading.filter((item) => item.id !== itemId);
          const pIdx = updatedPreserved.findIndex((item) => item.id === itemId);
          if (pIdx >= 0) {
            updatedPreserved[pIdx] = updatedItem;
          } else {
            updatedPreserved = [updatedItem, ...updatedPreserved];
          }
        } else {
          const fIdx = updatedFading.findIndex((item) => item.id === itemId);
          if (fIdx >= 0) {
            updatedFading[fIdx] = updatedItem;
          } else {
            updatedFading = [updatedItem, ...updatedFading];
          }
        }

        return {
          ...prev,
          memoryVault: {
            ...prev.memoryVault,
            preservedCount: updatedPreserved.length,
            fadingCount: updatedFading.length,
            preservedItems: updatedPreserved,
            fadingItems: updatedFading,
            quickSessionDuration: updatedFading.length === 0 ? "Siap dimulai" : "~3 mnt",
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

        // Trigger background sync to ensure full alignment with Supabase
        debouncedFetch();
        return true;
      } catch (err) {
        console.warn('[useHorizonData] Background sync note:', err);
        return true;
      }
    },
    [debouncedFetch]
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
    isInitialLoading,
    error,
    refetch: fetchData,
    submitReflection,
    submitRecallAnswer,
    submitProof,
  };
}
