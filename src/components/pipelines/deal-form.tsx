'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import type {
  Contact,
  Conversation,
  Deal,
  DealStatus,
  PipelineStage,
  Profile,
} from '@/types';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Check,
  X,
  Trash2,
  MessageSquare,
  Clock,
  Calendar,
  Sparkles,
  Zap,
  BookOpen,
  BellRing,
  Loader2,
  HelpCircle,
} from 'lucide-react';
import { toast } from '@/components/ui/app-toast';
import { cn } from '@/lib/utils';

export type MissionCategoryType = 'study' | 'action' | 'reminder';

interface DealFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deal?: Deal | null;
  pipelineId: string;
  stages: PipelineStage[];
  defaultStageId?: string;
  onSaved: () => void;
}

export function DealForm({
  open,
  onOpenChange,
  deal,
  pipelineId,
  stages,
  defaultStageId,
  onSaved,
}: DealFormProps) {
  const supabase = createClient();
  const { accountId } = useAuth();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MissionCategoryType>('action');
  const [focusMinutes, setFocusMinutes] = useState<number>(45);
  const [stageId, setStageId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [notes, setNotes] = useState('');
  const [motivationText, setMotivationText] = useState('');
  const [sendWhatsApp, setSendWhatsApp] = useState(true);
  const [phoneNumber, setPhoneNumber] = useState('');

  const [generatingMotivation, setGeneratingMotivation] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusAction, setStatusAction] = useState<DealStatus | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Sync state when opening sheet or editing deal
  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);

    if (deal) {
      setTitle(deal.title || '');
      setFocusMinutes(deal.value && deal.value > 0 ? deal.value : 45);
      setStageId(deal.stage_id || defaultStageId || stages[0]?.id || '');
      setDueDate(deal.expected_close_date || '');

      // Parse metadata from notes if present
      const rawNotes = deal.notes || '';
      if (rawNotes.includes('[Kategori: reminder]')) {
        setCategory('reminder');
      } else if (rawNotes.includes('[Kategori: study]')) {
        setCategory('study');
      } else {
        setCategory('action');
      }

      // Extract motivation if saved
      const motMatch = rawNotes.match(/\[Motivasi Hermes:\s*([^\]]+)\]/);
      if (motMatch && motMatch[1]) {
        setMotivationText(motMatch[1]);
      } else {
        setMotivationText('');
      }

      // Cleaned user notes
      const cleanNotes = rawNotes
        .replace(/\[Kategori:\s*[^\]]+\]/g, '')
        .replace(/\[Motivasi Hermes:\s*[^\]]+\]/g, '')
        .trim();
      setNotes(cleanNotes);
    } else {
      setTitle('');
      setCategory('action');
      setFocusMinutes(45);
      setStageId(defaultStageId || stages[0]?.id || '');
      setDueDate('');
      setDueTime('');
      setNotes('');
      setMotivationText('');
      setSendWhatsApp(true);
    }
  }, [open, deal, defaultStageId, stages]);

  // Generate contextual AI motivation via Hermes Agent
  const handleGenerateMotivation = async () => {
    if (!title.trim()) {
      toast.error(
        'Ketikkan judul misi terlebih dahulu agar Hermes dapat meracik motivasi yang relevan.'
      );
      return;
    }

    setGeneratingMotivation(true);
    try {
      const res = await fetch('/api/horizon/whatsapp/send-mission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate-motivation',
          missionTitle: title.trim(),
          category,
          notes,
        }),
      });

      const data = await res.json();
      if (data.success && data.motivation) {
        setMotivationText(data.motivation);
        toast.success('Pesan semangat Hermes berhasil diracik!');
      } else {
        toast.error(data.error || 'Gagal meracik motivasi AI');
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Koneksi terputus saat meracik motivasi';
      toast.error(message);
    } finally {
      setGeneratingMotivation(false);
    }
  };

  async function handleSave() {
    if (!title.trim() || !stageId) {
      toast.error('Judul misi dan tahap alur belajar wajib diisi.');
      return;
    }
    setSaving(true);

    try {
      // Build payload for new server-side mission creation route
      const payload = {
        missionTitle: title.trim(),
        category,
        focusMinutes,
        notes: notes.trim(),
        dueDate,
        dueTime,
        pipelineId,
        stageId,
        phoneNumber: phoneNumber.trim() || undefined,
        forceSend: false,
        // topicId will be resolved server-side from active topic
      };

      const res = await fetch('/api/horizon/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!data.success) {
        throw new Error(data.error || 'Gagal menyimpan misi');
      }

      // Handle server response statuses
      switch (data.data?.status) {
        case 'delivered':
          toast.success(
            'Misi disimpan & pengingat WhatsApp berhasil dikirim oleh Hermes Agent!'
          );
          break;
        case 'held':
          toast.info(
            data.data.circadianReason ||
              'Pengingat ditahan oleh Hermes (di luar jam aktif).'
          );
          break;
        case 'needs_phone':
          toast.info(
            'Misi disimpan. Hubungkan nomor WhatsApp di profil untuk menerima pengingat.'
          );
          break;
        case 'scheduled':
          toast.success(
            'Misi dijadwalkan. Pengingat WhatsApp dikirim Hermes pada waktunya.'
          );
          break;
        case 'queued':
          toast.success('Misi disimpan & dijadwalkan untuk pengiriman.');
          break;
        default:
          toast.success('Misi berhasil disimpan.');
      }

      onOpenChange(false);
      onSaved();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal menyimpan misi';
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(status: DealStatus) {
    if (!deal) return;
    setStatusAction(status);
    const { error } = await supabase
      .from('deals')
      .update({ status })
      .eq('id', deal.id);
    setStatusAction(null);
    if (error) {
      toast.error('Gagal memperbarui status');
      return;
    }
    toast.success(
      status === 'won'
        ? 'Misi ditandai selesai & terverifikasi!'
        : 'Status misi diperbarui'
    );
    onOpenChange(false);
    onSaved();
  }

  async function handleDelete() {
    if (!deal) return;
    setDeleting(true);
    const { error } = await supabase.from('deals').delete().eq('id', deal.id);
    setDeleting(false);
    if (error) {
      toast.error('Gagal menghapus misi');
      return;
    }
    toast.success('Misi berhasil dihapus');
    setConfirmDelete(false);
    onOpenChange(false);
    onSaved();
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full border-l border-[#ebe8e1] bg-white p-0 text-[#16282d] shadow-2xl sm:max-w-xl dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]"
      >
        <div className="flex h-full flex-col">
          {/* Header */}
          <SheetHeader className="border-b border-[#ebe8e1] bg-[#faf8f5] p-5 dark:border-white/10 dark:bg-[#152327]">
            <div className="flex items-center gap-2 text-[10px] font-bold tracking-wider text-[#2d6a4f] uppercase dark:text-[#95d5b2]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Personal Learning Command Center</span>
            </div>
            <SheetTitle className="mt-0.5 text-base font-bold text-[#16282d] dark:text-[#e5ede9]">
              {deal ? 'Edit Misi Pembelajaran' : 'Rancang Misi & Agenda Baru'}
            </SheetTitle>
          </SheetHeader>

          {/* Form Content */}
          <div className="dialectic-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
            {/* 1. Category Selector (3 Options) */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                Pilih Kategori Misi
              </Label>
              <div className="grid grid-cols-3 gap-2">
                {/* Option 1: Study */}
                <button
                  type="button"
                  onClick={() => setCategory('study')}
                  className={cn(
                    'flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-all',
                    category === 'study'
                      ? 'border-[#2d6a4f] bg-[#2d6a4f]/10 shadow-xs ring-1 ring-[#2d6a4f]/30 dark:bg-[#2d6a4f]/20'
                      : 'border-[#ebe8e1] bg-[#faf8f5] hover:border-[#2d6a4f]/40 hover:bg-white dark:border-white/10 dark:bg-[#152327] dark:hover:bg-[#1f353b]'
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Belajar</span>
                  </div>
                  <p className="text-[10px] leading-snug text-[#16282d]/60 dark:text-[#8ea5a0]">
                    Konsep, Sokratis, dan Active Recall
                  </p>
                </button>

                {/* Option 2: Action */}
                <button
                  type="button"
                  onClick={() => setCategory('action')}
                  className={cn(
                    'flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-all',
                    category === 'action'
                      ? 'border-[#d97706] bg-[#d97706]/10 shadow-xs ring-1 ring-[#d97706]/30 dark:bg-[#d97706]/20'
                      : 'border-[#ebe8e1] bg-[#faf8f5] hover:border-[#d97706]/40 hover:bg-white dark:border-white/10 dark:bg-[#152327] dark:hover:bg-[#1f353b]'
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#d97706] dark:text-amber-400">
                    <Zap className="h-3.5 w-3.5" />
                    <span>Bertindak</span>
                  </div>
                  <p className="text-[10px] leading-snug text-[#16282d]/60 dark:text-[#8ea5a0]">
                    Aksi Nyata & Karya Proyek Fisik
                  </p>
                </button>

                {/* Option 3: Reminder */}
                <button
                  type="button"
                  onClick={() => setCategory('reminder')}
                  className={cn(
                    'flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-all',
                    category === 'reminder'
                      ? 'border-[#4338ca] bg-[#4338ca]/10 shadow-xs ring-1 ring-[#4338ca]/30 dark:bg-[#4338ca]/20'
                      : 'border-[#ebe8e1] bg-[#faf8f5] hover:border-[#4338ca]/40 hover:bg-white dark:border-white/10 dark:bg-[#152327] dark:hover:bg-[#1f353b]'
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#4338ca] dark:text-indigo-400">
                    <BellRing className="h-3.5 w-3.5" />
                    <span>Pengingat</span>
                  </div>
                  <p className="text-[10px] leading-snug text-[#16282d]/60 dark:text-[#8ea5a0]">
                    Agenda Fleksibel & Tugas Kuliah
                  </p>
                </button>
              </div>
            </div>

            {/* 2. Mission Title */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                {category === 'reminder'
                  ? 'Judul Agenda / Tugas Pengingat'
                  : 'Judul Misi Pembelajaran'}
              </Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  category === 'reminder'
                    ? 'Contoh: Ke dosen pembimbing besok jam 11, Selesaikan tugas kalkulus jam 3 sore'
                    : category === 'action'
                      ? 'Contoh: Implementasikan antrean Redis & uji idempotency key'
                      : 'Contoh: Pahami perbedaan lexical scope dan closure di JavaScript'
                }
                className="rounded-xl border-[#ebe8e1] bg-[#faf8f5] text-xs text-[#16282d] placeholder:text-[#73787a] focus-visible:ring-1 focus-visible:ring-[#2d6a4f] sm:text-sm dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9] dark:placeholder:text-[#8ea5a0] dark:focus-visible:ring-[#52b788]"
              />
            </div>

            {/* 3. Schedule & Focus Time (Conditional: reminder doesn't require focus minutes) */}
            {category === 'reminder' ? (
              <div className="space-y-2.5 rounded-2xl border border-[#4338ca]/20 bg-[#4338ca]/5 p-3.5 dark:border-[#4338ca]/40 dark:bg-[#4338ca]/10">
                <div className="flex items-center justify-between">
                  <Label className="flex items-center gap-1.5 text-xs font-bold text-[#4338ca] dark:text-indigo-400">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Jadwal & Waktu Pengingat Agenda</span>
                  </Label>
                  <span className="text-[10px] font-medium text-[#4338ca]/80 dark:text-indigo-300">
                    Tanpa durasi fokus — fokus pada agenda
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold text-[#16282d]/70 dark:text-[#8ea5a0]">
                      Tanggal Agenda:
                    </span>
                    <Input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-9 rounded-xl border-[#ebe8e1] bg-white text-xs text-[#16282d] dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9]"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold text-[#16282d]/70 dark:text-[#8ea5a0]">
                      Jam Pelaksanaan:
                    </span>
                    <Input
                      type="time"
                      value={dueTime}
                      onChange={(e) => setDueTime(e.target.value)}
                      placeholder="11:00"
                      className="h-9 rounded-xl border-[#ebe8e1] bg-white text-xs text-[#16282d] dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Date & Time */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1 text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                    <Calendar className="h-3.5 w-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    <span>Target Tanggal Selesai</span>
                  </Label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="h-9 rounded-xl border-[#ebe8e1] bg-[#faf8f5] text-xs text-[#16282d] dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9]"
                  />
                </div>

                {/* Focus Minutes Chips */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="flex items-center gap-1 text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                      <Clock className="h-3.5 w-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                      <span>Durasi Menit Fokus</span>
                    </Label>
                    <span className="font-mono text-[10px] font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
                      {focusMinutes} Menit
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[25, 45, 60, 90].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setFocusMinutes(mins)}
                        className={cn(
                          'flex-1 rounded-lg border py-1.5 font-mono text-xs font-bold transition-colors',
                          focusMinutes === mins
                            ? 'border-[#16282d] bg-[#16282d] text-white dark:border-[#2d6a4f] dark:bg-[#2d6a4f]'
                            : 'border-[#ebe8e1] bg-[#faf8f5] text-[#16282d]/70 hover:bg-white dark:border-white/10 dark:bg-[#152327] dark:text-[#8ea5a0] dark:hover:bg-[#1f353b]'
                        )}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 4. Stage Selector */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                Tahap Siklus Tri-Nga
              </Label>
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className="h-10 w-full rounded-xl border border-[#ebe8e1] bg-[#faf8f5] px-3 text-xs font-medium text-[#16282d] outline-none focus:border-[#2d6a4f] dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9] dark:focus:border-[#52b788]"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 5. Notes & AI Motivation Box */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                  Panduan & Catatan Eksekusi
                </Label>
                <button
                  type="button"
                  onClick={handleGenerateMotivation}
                  disabled={generatingMotivation || !title.trim()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#2d6a4f]/10 px-2.5 py-1 text-[11px] font-bold text-[#2d6a4f] transition-colors hover:bg-[#2d6a4f]/20 disabled:opacity-40 dark:bg-[#2d6a4f]/20 dark:text-[#95d5b2] dark:hover:bg-[#2d6a4f]/30"
                >
                  {generatingMotivation ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Meracik Motivasi...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3 w-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
                      <span>Buat Motivasi Hermes</span>
                    </>
                  )}
                </button>
              </div>

              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Tuliskan catatan atau instruksi spesifik yang ingin diingat..."
                className="rounded-xl border-[#ebe8e1] bg-[#faf8f5] text-xs text-[#16282d] placeholder:text-[#73787a] focus-visible:ring-1 focus-visible:ring-[#2d6a4f] sm:text-sm dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9] dark:placeholder:text-[#8ea5a0] dark:focus-visible:ring-[#52b788]"
              />

              {/* Motivation Preview Banner */}
              {motivationText && (
                <div className="animate-in fade-in space-y-1 rounded-xl border border-[#2d6a4f]/25 bg-[#cbead9]/20 p-3 duration-200 dark:border-[#52b788]/30 dark:bg-[#1a382b]/50">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-[#2d6a4f] uppercase dark:text-[#95d5b2]">
                    <Sparkles className="h-3 w-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    <span>Pesan Semangat Pamong Hermes (AI):</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#16282d]/85 italic dark:text-[#e5ede9]/85">
                    &ldquo;{motivationText}&rdquo;
                  </p>
                </div>
              )}
            </div>

            {/* 6. WhatsApp Proactive Reminder Option */}
            <div className="space-y-3 rounded-2xl border border-[#ebe8e1] bg-[#faf8f5] p-3.5 dark:border-white/10 dark:bg-[#152327]">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={sendWhatsApp}
                  onChange={(e) => setSendWhatsApp(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#ebe8e1] text-[#2d6a4f] focus:ring-[#2d6a4f] dark:border-white/10"
                />
                <div>
                  <span className="flex items-center gap-1.5 text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                    <MessageSquare className="h-3.5 w-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    Tembakkan Pengingat Proaktif ke WhatsApp
                  </span>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#16282d]/65 dark:text-[#8ea5a0]">
                    Hermes Agent akan otomatis mengirim pesan WA lengkap dengan
                    jadwal, durasi fokus, dan pesan motivasi.
                  </p>
                </div>
              </label>

              {sendWhatsApp && (
                <div className="border-t border-[#ebe8e1]/60 pt-2 dark:border-white/10">
                  <Label className="mb-1 block text-[11px] font-semibold text-[#16282d]/70 dark:text-[#8ea5a0]">
                    Nomor WhatsApp Penerima (Opsional jika sudah ada di profil):
                  </Label>
                  <Input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="Contoh: 08123456789 atau 628123456789"
                    className="h-8 rounded-xl border-[#ebe8e1] bg-white text-xs text-[#16282d] placeholder:text-[#73787a] dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9] dark:placeholder:text-[#8ea5a0]"
                  />
                </div>
              )}
            </div>

            {/* 7. Status Actions if editing existing deal */}
            {deal && (
              <div className="space-y-2 rounded-xl border border-[#ebe8e1] bg-[#faf8f5] p-3.5 dark:border-white/10 dark:bg-[#152327]">
                <p className="text-[10px] font-bold tracking-wider text-[#16282d]/50 uppercase dark:text-[#8ea5a0]">
                  Status Penyelesaian
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    onClick={() => handleStatusChange('won')}
                    disabled={!!statusAction || deal.status === 'won'}
                    className="flex-1 rounded-xl bg-[#2d6a4f] text-xs font-bold text-white hover:bg-[#1b4332]"
                  >
                    {statusAction === 'won' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <>
                        <Check className="mr-1 h-3.5 w-3.5" />
                        Tandai Selesai
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleStatusChange('lost')}
                    disabled={!!statusAction || deal.status === 'lost'}
                    className="flex-1 rounded-xl bg-rose-600 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    {statusAction === 'lost' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <>
                        <X className="mr-1 h-3.5 w-3.5" />
                        Tandai Dibatalkan
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Footer CTA */}
          <div className="border-t border-[#ebe8e1] bg-white p-4 dark:border-white/10 dark:bg-[#101c1e]">
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="flex-1 rounded-xl border-[#ebe8e1] text-xs font-semibold text-[#16282d]/70 hover:bg-[#faf8f5] dark:border-white/10 dark:text-[#8ea5a0] dark:hover:bg-[#152327]"
              >
                Batal
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving || !title.trim() || !stageId}
                className="flex-1 rounded-xl bg-[#16282d] text-xs font-bold text-white shadow-xs hover:bg-[#2c3e43] dark:bg-[#2d6a4f] dark:hover:bg-[#3b8564]"
              >
                {saving ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    <span>Menyimpan Misi...</span>
                  </>
                ) : deal ? (
                  'Simpan Perubahan'
                ) : (
                  'Simpan Misi & Kirim Pengingat'
                )}
              </Button>
            </div>

            {deal && (
              <div className="mt-2.5 text-center">
                {confirmDelete ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs dark:border-rose-900/50 dark:bg-rose-950/30">
                    <span className="text-[11px] text-rose-800 dark:text-rose-300">
                      Hapus misi ini?
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="cursor-pointer rounded px-2 py-0.5 text-[11px] text-[#16282d]/60 dark:text-[#8ea5a0]"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleting}
                        className="cursor-pointer rounded bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white"
                      >
                        {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Hapus Misi</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
