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
import { toast } from 'sonner';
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
      toast.error('Ketikkan judul misi terlebih dahulu agar Hermes dapat meracik motivasi yang relevan.');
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
    } catch (err: any) {
      toast.error(err.message || 'Koneksi terputus saat meracik motivasi');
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
      // 1. Prepare combined notes string with category and motivation metadata
      let enrichedNotes = notes.trim();
      enrichedNotes += `\n[Kategori: ${category}]`;
      if (motivationText.trim()) {
        enrichedNotes += `\n[Motivasi Hermes: ${motivationText.trim()}]`;
      }

      const payload: Record<string, any> = {
        title: title.trim(),
        value: category === 'reminder' ? 0 : focusMinutes,
        stage_id: stageId,
        notes: enrichedNotes.trim() || null,
        expected_close_date: dueDate || null,
        pipeline_id: pipelineId,
      };

      let savedDealId = deal?.id;

      if (deal) {
        const { error } = await supabase
          .from('deals')
          .update(payload)
          .eq('id', deal.id);
        if (error) throw error;
      } else {
        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user;
        if (!user || !accountId) {
          throw new Error('Sesi pengguna tidak valid');
        }

        const { data: newDeal, error } = await supabase
          .from('deals')
          .insert({
            ...payload,
            user_id: user.id,
            account_id: accountId,
          })
          .select('id')
          .single();

        if (error) throw error;
        savedDealId = newDeal?.id;
      }

      // 2. Proactive WhatsApp dispatch if enabled
      if (sendWhatsApp) {
        try {
          const res = await fetch('/api/horizon/whatsapp/send-mission', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              dealId: savedDealId,
              missionTitle: title.trim(),
              category,
              focusMinutes: category === 'reminder' ? 0 : focusMinutes,
              notes,
              dueDate,
              dueTime,
              motivationText: motivationText.trim(),
              phoneNumber: phoneNumber.trim() || undefined,
            }),
          });

          const waData = await res.json();
          if (waData.delivered) {
            toast.success('Misi disimpan & pengingat WhatsApp berhasil dikirim oleh Hermes Agent!');
          } else if (waData.needsPhoneNumber) {
            toast.info('Misi disimpan. Hubungkan nomor WhatsApp Anda di profil untuk menerima pengingat otomatis.');
          } else {
            toast.success('Misi berhasil disimpan.');
          }
        } catch (waErr) {
          console.warn('[deal-form] WhatsApp send notice:', waErr);
          toast.success('Misi berhasil disimpan.');
        }
      } else {
        toast.success(deal ? 'Misi berhasil diperbarui.' : 'Misi baru berhasil dibuat.');
      }

      onOpenChange(false);
      onSaved();
    } catch (err: any) {
      toast.error(err.message || 'Gagal menyimpan misi');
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
    toast.success(status === 'won' ? 'Misi ditandai selesai & terverifikasi!' : 'Status misi diperbarui');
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
        className="bg-white dark:bg-[#101c1e] border-l border-[#ebe8e1] dark:border-white/10 text-[#16282d] dark:text-[#e5ede9] sm:max-w-xl w-full p-0 shadow-2xl"
      >
        <div className="flex h-full flex-col">
          {/* Header */}
          <SheetHeader className="border-b border-[#ebe8e1] dark:border-white/10 p-5 bg-[#faf8f5] dark:bg-[#152327]">
            <div className="flex items-center gap-2 text-[10px] font-bold text-[#2d6a4f] dark:text-[#95d5b2] uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Personal Learning Command Center</span>
            </div>
            <SheetTitle className="text-[#16282d] dark:text-[#e5ede9] font-bold text-base mt-0.5">
              {deal ? 'Edit Misi Pembelajaran' : 'Rancang Misi & Agenda Baru'}
            </SheetTitle>
          </SheetHeader>

          {/* Form Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5 dialectic-scrollbar">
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
                    'p-3 rounded-xl border text-left transition-all flex flex-col gap-1.5',
                    category === 'study'
                      ? 'bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/20 border-[#2d6a4f] shadow-xs ring-1 ring-[#2d6a4f]/30'
                      : 'bg-[#faf8f5] dark:bg-[#152327] border-[#ebe8e1] dark:border-white/10 hover:bg-white dark:hover:bg-[#1f353b] hover:border-[#2d6a4f]/40'
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Belajar</span>
                  </div>
                  <p className="text-[10px] text-[#16282d]/60 dark:text-[#8ea5a0] leading-snug">
                    Konsep, Sokratis, dan Active Recall
                  </p>
                </button>

                {/* Option 2: Action */}
                <button
                  type="button"
                  onClick={() => setCategory('action')}
                  className={cn(
                    'p-3 rounded-xl border text-left transition-all flex flex-col gap-1.5',
                    category === 'action'
                      ? 'bg-[#d97706]/10 dark:bg-[#d97706]/20 border-[#d97706] shadow-xs ring-1 ring-[#d97706]/30'
                      : 'bg-[#faf8f5] dark:bg-[#152327] border-[#ebe8e1] dark:border-white/10 hover:bg-white dark:hover:bg-[#1f353b] hover:border-[#d97706]/40'
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#d97706] dark:text-amber-400">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Bertindak</span>
                  </div>
                  <p className="text-[10px] text-[#16282d]/60 dark:text-[#8ea5a0] leading-snug">
                    Aksi Nyata & Karya Proyek Fisik
                  </p>
                </button>

                {/* Option 3: Reminder */}
                <button
                  type="button"
                  onClick={() => setCategory('reminder')}
                  className={cn(
                    'p-3 rounded-xl border text-left transition-all flex flex-col gap-1.5',
                    category === 'reminder'
                      ? 'bg-[#4338ca]/10 dark:bg-[#4338ca]/20 border-[#4338ca] shadow-xs ring-1 ring-[#4338ca]/30'
                      : 'bg-[#faf8f5] dark:bg-[#152327] border-[#ebe8e1] dark:border-white/10 hover:bg-white dark:hover:bg-[#1f353b] hover:border-[#4338ca]/40'
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#4338ca] dark:text-indigo-400">
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Pengingat</span>
                  </div>
                  <p className="text-[10px] text-[#16282d]/60 dark:text-[#8ea5a0] leading-snug">
                    Agenda Fleksibel & Tugas Kuliah
                  </p>
                </button>
              </div>
            </div>

            {/* 2. Mission Title */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9]">
                {category === 'reminder' ? 'Judul Agenda / Tugas Pengingat' : 'Judul Misi Pembelajaran'}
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
                className="border-[#ebe8e1] dark:border-white/10 bg-[#faf8f5] dark:bg-[#152327] text-xs sm:text-sm text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] rounded-xl focus-visible:ring-1 focus-visible:ring-[#2d6a4f] dark:focus-visible:ring-[#52b788]"
              />
            </div>

            {/* 3. Schedule & Focus Time (Conditional: reminder doesn't require focus minutes) */}
            {category === 'reminder' ? (
              <div className="rounded-2xl border border-[#4338ca]/20 dark:border-[#4338ca]/40 bg-[#4338ca]/5 dark:bg-[#4338ca]/10 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-[#4338ca] dark:text-indigo-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Jadwal & Waktu Pengingat Agenda</span>
                  </Label>
                  <span className="text-[10px] text-[#4338ca]/80 dark:text-indigo-300 font-medium">
                    Tanpa durasi fokus — fokus pada agenda
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <span className="text-[10px] text-[#16282d]/70 dark:text-[#8ea5a0] font-semibold">Tanggal Agenda:</span>
                    <Input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327] text-xs text-[#16282d] dark:text-[#e5ede9] rounded-xl h-9"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-[#16282d]/70 dark:text-[#8ea5a0] font-semibold">Jam Pelaksanaan:</span>
                    <Input
                      type="time"
                      value={dueTime}
                      onChange={(e) => setDueTime(e.target.value)}
                      placeholder="11:00"
                      className="border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#152327] text-xs text-[#16282d] dark:text-[#e5ede9] rounded-xl h-9"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Date & Time */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    <span>Target Tanggal Selesai</span>
                  </Label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="border-[#ebe8e1] dark:border-white/10 bg-[#faf8f5] dark:bg-[#152327] text-xs text-[#16282d] dark:text-[#e5ede9] rounded-xl h-9"
                  />
                </div>

                {/* Focus Minutes Chips */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                      <span>Durasi Menit Fokus</span>
                    </Label>
                    <span className="text-[10px] font-mono font-bold text-[#2d6a4f] dark:text-[#95d5b2]">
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
                          'flex-1 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors',
                          focusMinutes === mins
                            ? 'bg-[#16282d] dark:bg-[#2d6a4f] text-white border-[#16282d] dark:border-[#2d6a4f]'
                            : 'bg-[#faf8f5] dark:bg-[#152327] text-[#16282d]/70 dark:text-[#8ea5a0] border-[#ebe8e1] dark:border-white/10 hover:bg-white dark:hover:bg-[#1f353b]'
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
                className="h-10 w-full rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#faf8f5] dark:bg-[#152327] px-3 text-xs font-medium text-[#16282d] dark:text-[#e5ede9] outline-none focus:border-[#2d6a4f] dark:focus:border-[#52b788]"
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
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2d6a4f] dark:text-[#95d5b2] bg-[#2d6a4f]/10 dark:bg-[#2d6a4f]/20 hover:bg-[#2d6a4f]/20 dark:hover:bg-[#2d6a4f]/30 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 cursor-pointer"
                >
                  {generatingMotivation ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Meracik Motivasi...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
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
                className="border-[#ebe8e1] dark:border-white/10 bg-[#faf8f5] dark:bg-[#152327] text-xs sm:text-sm text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] rounded-xl focus-visible:ring-1 focus-visible:ring-[#2d6a4f] dark:focus-visible:ring-[#52b788]"
              />

              {/* Motivation Preview Banner */}
              {motivationText && (
                <div className="p-3 rounded-xl border border-[#2d6a4f]/25 dark:border-[#52b788]/30 bg-[#cbead9]/20 dark:bg-[#1a382b]/50 space-y-1 animate-in fade-in duration-200">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#2d6a4f] dark:text-[#95d5b2] uppercase tracking-wider">
                    <Sparkles className="w-3 h-3 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    <span>Pesan Semangat Pamong Hermes (AI):</span>
                  </div>
                  <p className="text-xs text-[#16282d]/85 dark:text-[#e5ede9]/85 italic leading-relaxed">
                    &ldquo;{motivationText}&rdquo;
                  </p>
                </div>
              )}
            </div>

            {/* 6. WhatsApp Proactive Reminder Option */}
            <div className="p-3.5 rounded-2xl border border-[#ebe8e1] dark:border-white/10 bg-[#faf8f5] dark:bg-[#152327] space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendWhatsApp}
                  onChange={(e) => setSendWhatsApp(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#ebe8e1] dark:border-white/10 text-[#2d6a4f] focus:ring-[#2d6a4f]"
                />
                <div>
                  <span className="text-xs font-bold text-[#16282d] dark:text-[#e5ede9] flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-[#2d6a4f] dark:text-[#95d5b2]" />
                    Tembakkan Pengingat Proaktif ke WhatsApp
                  </span>
                  <p className="text-[11px] text-[#16282d]/65 dark:text-[#8ea5a0] mt-0.5 leading-relaxed">
                    Hermes Agent akan otomatis mengirim pesan WA lengkap dengan jadwal, durasi fokus, dan pesan motivasi.
                  </p>
                </div>
              </label>

              {sendWhatsApp && (
                <div className="pt-2 border-t border-[#ebe8e1]/60 dark:border-white/10">
                  <Label className="text-[11px] font-semibold text-[#16282d]/70 dark:text-[#8ea5a0] block mb-1">
                    Nomor WhatsApp Penerima (Opsional jika sudah ada di profil):
                  </Label>
                  <Input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="Contoh: 08123456789 atau 628123456789"
                    className="border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] text-xs text-[#16282d] dark:text-[#e5ede9] placeholder:text-[#73787a] dark:placeholder:text-[#8ea5a0] rounded-xl h-8"
                  />
                </div>
              )}
            </div>

            {/* 7. Status Actions if editing existing deal */}
            {deal && (
              <div className="space-y-2 rounded-xl border border-[#ebe8e1] dark:border-white/10 bg-[#faf8f5] dark:bg-[#152327] p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#16282d]/50 dark:text-[#8ea5a0]">
                  Status Penyelesaian
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    onClick={() => handleStatusChange('won')}
                    disabled={!!statusAction || deal.status === 'won'}
                    className="flex-1 bg-[#2d6a4f] text-white hover:bg-[#1b4332] text-xs font-bold rounded-xl"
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
                    className="flex-1 bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold rounded-xl"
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
          <div className="border-t border-[#ebe8e1] dark:border-white/10 bg-white dark:bg-[#101c1e] p-4">
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="flex-1 border-[#ebe8e1] dark:border-white/10 text-xs font-semibold text-[#16282d]/70 dark:text-[#8ea5a0] hover:bg-[#faf8f5] dark:hover:bg-[#152327] rounded-xl"
              >
                Batal
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving || !title.trim() || !stageId}
                className="flex-1 bg-[#16282d] dark:bg-[#2d6a4f] hover:bg-[#2c3e43] dark:hover:bg-[#3b8564] text-white text-xs font-bold rounded-xl shadow-xs"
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
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-3 py-1.5 text-xs">
                    <span className="text-rose-800 dark:text-rose-300 text-[11px]">Hapus misi ini?</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="text-[11px] text-[#16282d]/60 dark:text-[#8ea5a0] px-2 py-0.5 rounded cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleting}
                        className="bg-rose-600 text-white text-[11px] font-bold px-2 py-0.5 rounded cursor-pointer"
                      >
                        {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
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
