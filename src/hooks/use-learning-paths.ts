'use client';

import { useState, useEffect, useCallback } from 'react';
import type {
  LearningPathsPageData,
  LearningTargetBacklog,
} from '@/lib/horizon/types';
import { getDefaultLearningPathsData } from '@/lib/horizon/service';

export function useLearningPaths(userName = 'Alif') {
  const [data, setData] = useState<LearningPathsPageData>(() =>
    getDefaultLearningPathsData(userName)
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/horizon/learning-paths', {
        headers: { 'Content-Type': 'application/json' },
      });

      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }

      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat target kurikulum');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const addLearningTarget = useCallback(
    async (title: string, mode: 'socratic' | 'lecture' = 'socratic') => {
      const tempId = `target-${Date.now()}`;
      const newBacklogItem: LearningTargetBacklog = {
        id: tempId,
        statusTag: 'queue',
        statusLabel: 'Antrean',
        moduleCountLabel: mode === 'socratic' ? 'Sokratis Mikro' : 'Direct Lecture',
        title: title.trim(),
        description: `Kurikulum hasil dekonstruksi AI (${mode === 'socratic' ? 'Dialektika Pertanyaan' : 'Instruksi Terarah'}) siap dieksekusi.`,
        categoryTag: 'AI Ready',
        categoryIcon: 'brain',
        ctaLabel: 'Mulai Sekarang',
      };

      // Optimistic update
      setData((prev) => ({
        ...prev,
        activeTargetCount: prev.activeTargetCount + 1,
        backlog: [newBacklogItem, ...prev.backlog],
      }));

      // Background persistence to Supabase
      try {
        const res = await fetch('/api/horizon/learning-paths', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title.trim(),
            description: newBacklogItem.description,
            desiredOutcome: 'Aksi nyata tuntas terverifikasi',
          }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.data?.id) {
            setData((prev) => ({
              ...prev,
              backlog: prev.backlog.map((item) =>
                item.id === tempId ? { ...item, id: json.data.id } : item
              ),
            }));
          }
        }
      } catch (err) {
        console.warn('[useLearningPaths] Failed to persist new target:', err);
      }

      return true;
    },
    []
  );

  return {
    data,
    loading,
    error,
    addLearningTarget,
    refetch: fetchData,
  };
}
