'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NglakoniWorkspace } from '@/components/pipelines/nglakoni-workspace';

interface ProofModalProps {
  isOpen: boolean; onClose: () => void; missionTitle?: string; missionId?: string; onVerified?: () => void;
  mode?: 'socratic' | 'evidence';
}
export function NglakoniProofModal({ isOpen, onClose, missionTitle, missionId, mode = 'socratic' }: ProofModalProps) {
  return <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl bg-white text-[#16282d] border border-[#ebe8e1] rounded-2xl shadow-xl">
      <DialogHeader><DialogTitle className="text-base font-bold text-[#16282d]">{missionTitle || 'Bukti Karya Nyata'}</DialogTitle></DialogHeader>
      {missionId ? <MissionWorkspace key={missionId} missionId={missionId} mode={mode} /> :
        <p className="text-xs text-[#73787a]">Misi ini belum memiliki relasi topik yang tervalidasi. <Link href="/pipelines" className="text-[#496457] underline">Buka Papan Aksi untuk memilih topik dan memulai misi.</Link></p>}
    </DialogContent>
  </Dialog>;
}
function MissionWorkspace({ missionId, mode }: { missionId: string; mode: 'socratic' | 'evidence' }) {
  const [topicId, setTopicId] = useState<string>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/horizon/nglakoni?missionId=${encodeURIComponent(missionId)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => { const json = await response.json(); if (!response.ok || !json.success) throw new Error(json.error || 'Misi tidak tersedia.'); return json.data; })
      .then(data => { if (!controller.signal.aborted) setTopicId(data.topic.id); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [missionId]);
  if (error) return <p role="alert">{error}</p>;
  return topicId ? <NglakoniWorkspace key={topicId} topicId={topicId} mode={mode} /> : <p>Memuat misi…</p>;
}
