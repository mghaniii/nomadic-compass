'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { LearningPathsPageData, LearningPathModule } from '@/lib/horizon/types';
import { getDefaultLearningPathsData } from '@/lib/horizon/dashboard-defaults';
import { learningRequest } from '@/components/pipelines/nglakoni-workspace';

const LEARNING_PATHS_CACHE_KEY = 'nomadic_learning_paths_cache_v1';

export interface AddLearningTargetResult {
  fallback: boolean;
  warning?: string;
  syllabusTruncated: boolean;
}

export function useLearningPaths(userName = 'Pembelajar') {
  const buildPlaceholder = useCallback(() => {
    const initial = getDefaultLearningPathsData(userName);
    initial.activeTargetCount = 0;
    initial.sprint.modules = [];
    initial.sprint.targetGoal = { ...initial.sprint.targetGoal, id: '', title: 'Memuat target belajar…', progressPercent: 0, milestoneRatioLabel: 'Belum dimuat' };
    return initial;
  }, [userName]);

  const [data, setData] = useState<LearningPathsPageData>(buildPlaceholder);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Unix ms hingga rate-limit breakdown reset; komponen memakainya untuk countdown tombol. */
  const [rateLimitUntil, setRateLimitUntil] = useState(0);
  const isFetchingRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stale-While-Revalidate: hidrasi instan dari memori lokal saat reload,
  // menyingkirkan content-swap placeholder -> data asli pada hard load.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const cachedRaw = localStorage.getItem(LEARNING_PATHS_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached?.sprint && Array.isArray(cached.backlog)) {
          setData(cached);
          setLoading(false);
        }
      }
    } catch {
      // abaikan error parse/kvota
    }
  }, []);

  const fetchData = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      const result = await learningRequest<LearningPathsPageData>('/api/horizon/learning-paths');
      setData(result);
      setError(null);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(LEARNING_PATHS_CACHE_KEY, JSON.stringify(result));
        } catch {
          // abaikan error kvota storage
        }
      }
    } catch (err) { setError((err as Error).message); }
    finally { setLoading(false); isFetchingRef.current = false; }
  }, []);

  // Debounce supaya polling 10 detik + window focus tidak menumpuk request.
  const debouncedFetch = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => { void fetchData(); }, 300);
  }, [fetchData]);

  useEffect(() => {
    void fetchData();
    window.addEventListener('focus', debouncedFetch);
    const timer = setInterval(() => { if (!document.hidden) debouncedFetch(); }, 10000);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      clearInterval(timer);
      window.removeEventListener('focus', debouncedFetch);
    };
  }, [fetchData, debouncedFetch]);
  const addLearningTarget = useCallback(async (title: string, mode: 'socratic' | 'lecture' = 'socratic', file?: File | null): Promise<AddLearningTargetResult> => {
    let aiModules: LearningPathModule[] | undefined;
    let fallbackWarning: string | undefined;

    // Pemotongan modul AI: JSON untuk topik bebas, FormData saat ada berkas silabus
    let response: Response;
    if (file) {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('mode', mode);
      formData.append('file', file);
      response = await fetch('/api/horizon/learning-paths/breakdown', { method: 'POST', body: formData });
    } else {
      response = await fetch('/api/horizon/learning-paths/breakdown', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: title.trim(), mode }) });
    }
    if (!response.ok) {
      const errJson = await response.json().catch(() => null);
      if (response.status === 429 && typeof errJson?.retry_after_seconds === 'number') {
        setRateLimitUntil(Date.now() + errJson.retry_after_seconds * 1000);
        throw new Error(
          `Terlalu sering membuat kurikulum baru. Coba lagi dalam ${errJson.retry_after_seconds} detik.`
        );
      }
      throw new Error(errJson?.error || 'Kurikulum belum dapat disiapkan. Silakan coba lagi.');
    }
    const generated = await response.json();
    if (Array.isArray(generated.modules)) aiModules = generated.modules;
    if (generated.source === 'fallback' || generated.warning) fallbackWarning = generated.warning;
    const syllabusTruncated = Boolean(generated.syllabusTruncated);

    // Judul target: usulan AI dari analisis isi silabus bila ada & valid,
    // jika tidak (mode topik bebas / fallback AI) pakai teks textarea pengguna.
    let targetTitle = title.trim();
    if (typeof generated.topicTitle === 'string' && generated.topicTitle.trim().length >= 3) {
      targetTitle = generated.topicTitle.trim();
    }

    const created = await learningRequest<{ id: string }>('/api/horizon/learning-paths', 'POST', { title: targetTitle, aiModules,
      description: 'Kurikulum pembelajaran mandiri', desiredOutcome: 'Terapkan konsep dalam karya nyata yang dapat dijelaskan.' });
    await learningRequest('/api/horizon/learning-paths', 'PATCH', { targetId: created.id });
    await fetchData();
    return { fallback: Boolean(fallbackWarning), warning: fallbackWarning, syllabusTruncated };
  }, [fetchData]);
  const activateTarget = useCallback(async (targetId: string) => {
    // 0ms Optimistic Transition: perbarui UI kartu sprint dan backlog seketika
    setData((prev) => {
      const selected = prev.backlog.find((b) => b.id === targetId);
      if (!selected) return prev;

      const previousSprintGoal = prev.sprint.targetGoal;
      const updatedBacklog = prev.backlog.filter((b) => b.id !== targetId);

      if (previousSprintGoal?.id && previousSprintGoal.id !== targetId && previousSprintGoal.title !== 'Belum ada target aktif') {
        updatedBacklog.unshift({
          id: previousSprintGoal.id,
          title: previousSprintGoal.title,
          description: previousSprintGoal.description || '',
          statusTag: 'queue',
          statusLabel: 'Tersimpan',
          moduleCountLabel: 'Kurikulum tersimpan',
          categoryTag: 'Target Belajar',
          categoryIcon: 'brain',
          ctaLabel: 'Mulai Sekarang',
        });
      }

      // Modul placeholder saat loading — fetchData() akan isi data asli dari server
      const placeholderModules: LearningPathModule[] = [1, 2, 3].map((num) => ({
        id: `mod-${num}-${selected.id}`,
        moduleNumber: String(num).padStart(2, '0'),
        moduleType: (num === 1 ? 'course' : (num === 2 ? 'project' : 'review')) as 'course' | 'project' | 'review',
        title: num === 1 ? 'Memuat modul...' : (num === 2 ? 'Menunggu modul sebelumnya' : 'Menunggu modul sebelumnya'),
        description: 'Data modul akan muncul setelah aktivasi selesai.',
        typeLabel: `MODUL ${String(num).padStart(2, '0')}`,
        status: num === 1 ? 'active' : 'locked',
        statusLabel: num === 1 ? 'Siap Dimulai' : 'Terkunci',
        evaluationData: undefined,
        proofData: undefined,
      }));

      return {
        ...prev,
        activeTargetCount: 1,
        sprint: {
          ...prev.sprint,
          sprintTitle: 'Target Belajar Aktif',
          targetGoal: {
            ...prev.sprint.targetGoal,
            id: selected.id,
            title: selected.title,
            description: selected.description,
            progressPercent: 0,
            milestoneRatioLabel: '0/4 langkah Tri-Nga selesai',
          },
          modules: placeholderModules,
        },
        backlog: updatedBacklog,
      };
    });

    try {
      await learningRequest('/api/horizon/learning-paths', 'PATCH', { targetId });
      await fetchData();
      return true;
    } catch (err) {
      await fetchData();
      throw err;
    }
  }, [fetchData]);

  const deleteTarget = useCallback(async (targetId: string) => {
    setData((prev) => {
      const target = prev.backlog.find((b) => b.id === targetId);
      const newArchived = target
        ? [{ id: target.id, title: target.title, description: target.description, updatedAt: new Date().toISOString() }, ...(prev.archived || [])]
        : prev.archived;
      return {
        ...prev,
        backlog: prev.backlog.filter((b) => b.id !== targetId),
        archived: newArchived,
      };
    });

    await learningRequest(`/api/horizon/learning-paths?topicId=${encodeURIComponent(targetId)}`, 'DELETE');
    await fetchData();
    return true;
  }, [fetchData]);

  const restoreTarget = useCallback(async (targetId: string) => {
    setData((prev) => {
      const restored = prev.archived?.find((a) => a.id === targetId);
      const newBacklog = restored
        ? [
            {
              id: restored.id,
              title: restored.title,
              description: restored.description,
              statusTag: 'queue' as const,
              statusLabel: 'Tersimpan',
              moduleCountLabel: 'Kurikulum tersimpan',
              categoryTag: 'Target Belajar',
              categoryIcon: 'brain' as const,
              ctaLabel: 'Mulai Sekarang',
            },
            ...prev.backlog,
          ]
        : prev.backlog;
      return {
        ...prev,
        archived: prev.archived?.filter((a) => a.id !== targetId),
        backlog: newBacklog,
      };
    });

    await learningRequest('/api/horizon/learning-paths', 'PATCH', { action: 'restore', targetId });
    await fetchData();
    return true;
  }, [fetchData]);

  const hardDeleteTarget = useCallback(async (targetId: string) => {
    setData((prev) => ({
      ...prev,
      archived: prev.archived?.filter((a) => a.id !== targetId),
    }));

    await learningRequest(`/api/horizon/learning-paths?topicId=${encodeURIComponent(targetId)}&hard=true`, 'DELETE');
    await fetchData();
    return true;
  }, [fetchData]);
  const cancelActiveTarget = useCallback(async (targetId: string) => {
    await learningRequest('/api/horizon/learning-paths', 'PATCH', { action: 'cancel', targetId });
    await fetchData();
    return true;
  }, [fetchData]);
  return { data, loading, error, addLearningTarget, activateTarget, deleteTarget, restoreTarget, hardDeleteTarget, cancelActiveTarget, refetch: fetchData, rateLimitUntil };
}
