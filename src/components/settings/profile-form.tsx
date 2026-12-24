'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { toast } from '@/components/ui/app-toast';
import {
  Loader2,
  User as UserIcon,
  Settings,
  Download,
  Sparkles,
  BellOff,
  Database,
  ArrowUpRight,
  FileText,
  Clock,
  LogOut,
  RefreshCw,
  FolderLock,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';

import { useAuth, type Learner } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { glassCard, insetSurface } from './surfaces';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  normalizeTimeToHHmm,
  type UpdateLearnerProfileInput,
} from '@/lib/settings/profile-schema';

// Lazy load BrainKnowledgeVaultDrawer to keep bundle lean
const BrainKnowledgeVaultDrawer = dynamic(
  () =>
    import('@/components/horizon/brain-knowledge-vault-drawer').then(
      (m) => m.BrainKnowledgeVaultDrawer
    ),
  { ssr: false }
);

interface ProfileSummaryData {
  stats: {
    verifiedProofs: number;
    averageRetention: number;
    streakDays: number;
    indexedDocuments: number;
    indexedChunks: number;
  };
  activeTopic: {
    id: string | null;
    title: string;
    targetOutcome: string;
  };
  sources: Array<{
    id: string;
    title: string;
    sourceType: string;
    status: string;
    embeddingModel: string;
    chunkCount: number;
    createdAt: string;
  }>;
}

interface ProfileFormContentProps {
  user: User | null;
  learner: Learner;
  refreshLearner: (updated?: Learner | null) => Promise<void>;
  signOut: () => Promise<void>;
}

function ProfileFormContent({
  user,
  learner,
  refreshLearner,
  signOut,
}: ProfileFormContentProps) {
  // Direct state initialization from learner prop — zero setState in effect!
  const [displayName, setDisplayName] = useState(learner.display_name || '');
  const [timezone, setTimezone] = useState(learner.timezone || 'Asia/Jakarta');
  const [schedulerMode, setSchedulerMode] = useState<
    'fixed' | 'adaptive' | 'hybrid'
  >(learner.scheduler_mode || 'hybrid');
  const [activeStartTime, setActiveStartTime] = useState(
    normalizeTimeToHHmm(learner.active_start_time || '07:00:00')
  );
  const [activeEndTime, setActiveEndTime] = useState(
    normalizeTimeToHHmm(learner.active_end_time || '22:00:00')
  );
  const [dndStartTime, setDndStartTime] = useState(
    normalizeTimeToHHmm(learner.dnd_start_time || '22:00:00')
  );
  const [dndEndTime, setDndEndTime] = useState(
    normalizeTimeToHHmm(learner.dnd_end_time || '07:00:00')
  );

  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [vaultDrawerOpen, setVaultDrawerOpen] = useState(false);

  // Summary data state
  const [summary, setSummary] = useState<ProfileSummaryData | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  // Fetch real statistics and vault summary on mount
  useEffect(() => {
    let ignore = false;
    async function loadSummary() {
      try {
        const res = await fetch('/api/horizon/profile/summary', {
          headers: { 'Content-Type': 'application/json' },
        });
        if (res.ok) {
          const json = await res.json();
          if (!ignore && json.success && json.data) {
            setSummary(json.data);
          }
        }
      } catch (err) {
        console.warn('[ProfileForm] Error fetching profile summary:', err);
      } finally {
        if (!ignore) {
          setSummaryLoading(false);
        }
      }
    }
    loadSummary();
    return () => {
      ignore = true;
    };
  }, []);

  // Dirty check: compares all 7 controlled fields against current learner state
  const dirty = useMemo(() => {
    return (
      displayName.trim() !== (learner.display_name || '').trim() ||
      timezone !== (learner.timezone || 'Asia/Jakarta') ||
      schedulerMode !== (learner.scheduler_mode || 'hybrid') ||
      activeStartTime !==
        normalizeTimeToHHmm(learner.active_start_time || '07:00:00') ||
      activeEndTime !==
        normalizeTimeToHHmm(learner.active_end_time || '22:00:00') ||
      dndStartTime !==
        normalizeTimeToHHmm(learner.dnd_start_time || '22:00:00') ||
      dndEndTime !== normalizeTimeToHHmm(learner.dnd_end_time || '07:00:00')
    );
  }, [
    learner,
    displayName,
    timezone,
    schedulerMode,
    activeStartTime,
    activeEndTime,
    dndStartTime,
    dndEndTime,
  ]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      toast.error('Display name tidak boleh kosong');
      return;
    }

    const payload: UpdateLearnerProfileInput = {
      displayName: trimmedName,
      timezone: timezone as UpdateLearnerProfileInput['timezone'],
      schedulerMode,
      activeStartTime,
      activeEndTime,
      dndStartTime,
      dndEndTime,
    };

    setSaving(true);
    try {
      const res = await fetch('/api/horizon/learner', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal menyimpan profil.');
      }

      // Instant sync to AuthContext without extra DB roundtrip
      await refreshLearner(json.data);
      toast.success('Pengaturan profil dan jadwal berhasil disimpan');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Terjadi kesalahan sistem';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (err) {
      console.error('[ProfileForm] signOut failed:', err);
      toast.error('Gagal keluar sesi');
      setSigningOut(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const initial = (displayName || learner.display_name || user?.email || 'P')
    .charAt(0)
    .toUpperCase();

  return (
    <>
      <section className="max-w-6xl space-y-8 print:p-0">
        {/* Header */}
        <div className="space-y-4 print:hidden">
          <div className="flex items-center justify-between">
            <Link
              href="/dashboard"
              className="bg-muted text-muted-foreground hover:text-foreground inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-4"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
              <span>Kembali ke Dashboard</span>
            </Link>
            <div className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
              <span className="bg-secondary h-2 w-2 animate-pulse rounded-full" />
              <span>Sistem Kognitif Aktif v2.4</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <h1 className="text-primary text-2xl font-bold">
                Pusat Kendali Diri & Profil
              </h1>
              <Badge variant="secondary" className="text-xs">
                /profile
              </Badge>
            </div>
            <p className="text-muted-foreground text-sm">
              Kelola identitas belajar, ritme sirkadian, dan preferensi jadwal
              Anda.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Left Sidebar */}
          <aside className="space-y-6 lg:col-span-1">
            {/* Identity Card */}
            <Card className={glassCard}>
              <CardContent className="space-y-4 pt-6">
                <div className="flex flex-col items-center text-center">
                  <div className="relative">
                    <div className="bg-primary text-primary-foreground flex h-24 w-24 items-center justify-center rounded-full text-3xl font-bold shadow-md">
                      {initial}
                    </div>
                  </div>
                  <h3 className="mt-3 text-lg font-semibold">
                    {displayName || learner.display_name || user?.email}
                  </h3>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge variant="secondary" className="text-xs">
                      <UserIcon className="mr-1 size-3" />
                      Learner
                    </Badge>
                    <span className="text-muted-foreground text-xs">•</span>
                    <Badge
                      variant="secondary"
                      className="bg-secondary/20 text-secondary text-xs"
                    >
                      <span>Praktisi Nglakoni</span>
                      <span className="ml-1">🛠️</span>
                    </Badge>
                  </div>
                </div>

                {/* Target Utama Dinamis */}
                <div className="space-y-2 border-t pt-2 text-left">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                      Target Utama Aktif
                    </span>
                    <Link
                      href="/learning-paths"
                      title="Kelola Jalur Belajar"
                      className="text-muted-foreground hover:text-foreground p-1 transition-colors"
                    >
                      <Settings className="size-4" />
                    </Link>
                  </div>
                  <p className="text-foreground text-sm font-medium italic">
                    &ldquo;
                    {summary?.activeTopic.title ||
                      'Memulai Pembelajaran Mandiri'}
                    &rdquo;
                  </p>
                  <p className="text-muted-foreground line-clamp-2 text-xs">
                    {summary?.activeTopic.targetOutcome}
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Indikator Ketekunan (Statistik Riil) */}
            <Card className={glassCard}>
              <CardContent className="space-y-4 pt-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-foreground text-sm font-semibold">
                    Indikator Ketekunan
                  </h3>
                  <Badge variant="outline" className="text-[11px] font-normal">
                    Realtime DB
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className={`${insetSurface} rounded-xl p-3`}>
                    <div className="text-muted-foreground text-xs">
                      Karya Fisik
                    </div>
                    <div className="text-foreground mt-1 text-xl font-bold">
                      {summaryLoading
                        ? '...'
                        : (summary?.stats.verifiedProofs ?? 0)}
                    </div>
                    <div className="text-secondary text-xs font-medium">
                      Tuntas
                    </div>
                  </div>
                  <div className={`${insetSurface} rounded-xl p-3`}>
                    <div className="text-muted-foreground text-xs">Retensi</div>
                    <div className="text-foreground mt-1 text-xl font-bold">
                      {summaryLoading
                        ? '...'
                        : `${summary?.stats.averageRetention ?? 85}%`}
                    </div>
                    <div className="text-secondary text-xs font-medium">
                      Ebbinghaus
                    </div>
                  </div>
                  <div className={`${insetSurface} rounded-xl p-3`}>
                    <div className="text-muted-foreground text-xs">Streak</div>
                    <div className="text-foreground mt-1 text-xl font-bold">
                      {summaryLoading
                        ? '...'
                        : `${summary?.stats.streakDays ?? 0} Hari`}
                    </div>
                    <div className="text-secondary text-xs font-medium">
                      Konsisten
                    </div>
                  </div>
                  <div className={`${insetSurface} rounded-xl p-3`}>
                    <div className="text-muted-foreground text-xs">Dokumen</div>
                    <div className="text-foreground mt-1 text-xl font-bold">
                      {summaryLoading
                        ? '...'
                        : (summary?.stats.indexedDocuments ?? 0)}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      Terindeks
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Print Action */}
            <Button
              variant="outline"
              onClick={handlePrint}
              className="w-full gap-2 print:hidden"
            >
              <Download className="size-4" />
              <span>Cetak / Simpan Portofolio (PDF)</span>
            </Button>
          </aside>

          {/* Right Content */}
          <main className="space-y-6 lg:col-span-2">
            {/* AI Chat & Persona Section */}
            <Card className={glassCard}>
              <CardContent className="space-y-4 pt-6">
                <div className="flex items-center gap-3">
                  <div className="bg-muted text-primary flex h-10 w-10 items-center justify-center rounded-xl">
                    <Sparkles className="size-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold">
                      Sesi Chat & Persona AI
                    </h2>
                    <p className="text-muted-foreground text-xs">
                      Metode panduan berpikir dalam dialog sokratis
                    </p>
                  </div>
                </div>

                <div className="text-muted-foreground bg-secondary/20 rounded-xl p-3 text-xs">
                  <span>💡</span> Pemilihan persona AI kini dikelola langsung di{' '}
                  <strong>Halaman Chat Web</strong> agar adaptif dengan konteks
                  materi
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="bg-secondary/20 border-secondary/30 rounded-xl border p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-2xl">🏛️</span>
                      <Badge variant="secondary" className="text-xs">
                        <span className="bg-secondary mr-1.5 h-1.5 w-1.5 rounded-full" />
                        Aktif
                      </Badge>
                    </div>
                    <h4 className="text-sm font-semibold">Sokratis</h4>
                    <p className="text-muted-foreground mt-1 text-xs">
                      Pamong Bijak - Dialektika reflektif
                    </p>
                  </div>
                  <div className={`${insetSurface} rounded-xl p-3`}>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-2xl">😄</span>
                      <span className="text-muted-foreground text-xs">
                        Tersedia
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold">Santai</h4>
                    <p className="text-muted-foreground mt-1 text-xs">
                      Teman Ngopi - Analogi kasual
                    </p>
                  </div>
                  <div className={`${insetSurface} rounded-xl p-3`}>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-2xl">😏</span>
                      <span className="text-muted-foreground text-xs">
                        Tersedia
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold">Sarkas</h4>
                    <p className="text-muted-foreground mt-1 text-xs">
                      Coach Pedas - Tough love
                    </p>
                  </div>
                </div>

                <Link
                  href="/inbox"
                  className="bg-background hover:bg-muted inline-flex w-full items-center justify-between rounded-xl border px-4 py-2 text-sm font-medium transition-colors print:hidden"
                >
                  <span>Buka Halaman Chat Web</span>
                  <ArrowUpRight className="size-4" />
                </Link>
              </CardContent>
            </Card>

            {/* Profile & Scheduling Form */}
            <form onSubmit={onSubmit}>
              <Card className={glassCard}>
                <CardContent className="space-y-6 pt-6">
                  {/* Bagian Identitas */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <UserIcon className="text-primary size-4" />
                      <h3 className="text-base font-semibold">
                        Identitas Pembelajar
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="display-name">Nama Tampilan</Label>
                        <Input
                          id="display-name"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Nama panggilan belajar Anda"
                          disabled={saving}
                          maxLength={100}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="timezone">Zona Waktu (Timezone)</Label>
                        <Select
                          value={timezone}
                          onValueChange={(val) => val && setTimezone(val)}
                        >
                          <SelectTrigger id="timezone" className="w-full">
                            <SelectValue placeholder="Pilih timezone" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Asia/Jakarta">
                              Jakarta (WIB)
                            </SelectItem>
                            <SelectItem value="Asia/Singapore">
                              Singapura (SGT)
                            </SelectItem>
                            <SelectItem value="Australia/Sydney">
                              Sydney (AEST)
                            </SelectItem>
                            <SelectItem value="Europe/London">
                              London (GMT)
                            </SelectItem>
                            <SelectItem value="America/New_York">
                              New York (EST)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  {/* Bagian Ritme Sirkadian & Penjadwalan */}
                  <div className="space-y-4 border-t pt-4">
                    <div className="flex items-center gap-3">
                      <div className="bg-muted text-primary flex h-8 w-8 items-center justify-center rounded-lg">
                        <BellOff className="size-4" />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold">
                          Penjadwalan Etis & WhatsApp DND
                        </h3>
                        <p className="text-muted-foreground text-xs">
                          Melindungi ritme sirkadian dari interupsi belajar di
                          jam istirahat
                        </p>
                      </div>
                    </div>

                    {/* Banner Jam Bebas Gangguan */}
                    <div className="bg-primary/10 border-primary/20 flex items-center gap-3 rounded-xl border p-3">
                      <div className="bg-primary/20 flex h-9 w-9 items-center justify-center rounded-full text-lg">
                        🌙
                      </div>
                      <div>
                        <div className="text-sm font-semibold">
                          Jam Bebas Gangguan (DND): {dndStartTime} -{' '}
                          {dndEndTime}
                        </div>
                        <p className="text-muted-foreground mt-0.5 text-xs">
                          Notifikasi WhatsApp dan evaluasi aktif ditahan secara
                          otomatis
                        </p>
                      </div>
                    </div>

                    {/* Scheduler Mode Radios */}
                    <div className="space-y-2">
                      <label
                        className={`flex items-start gap-3 rounded-xl p-3 ${insetSurface} cursor-pointer transition-all ${
                          schedulerMode === 'hybrid'
                            ? 'ring-primary bg-primary/5 ring-1'
                            : 'hover:bg-muted/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="scheduler_mode"
                          value="hybrid"
                          checked={schedulerMode === 'hybrid'}
                          onChange={() => setSchedulerMode('hybrid')}
                          className="accent-primary mt-1 h-4 w-4 cursor-pointer"
                        />
                        <div>
                          <div className="text-sm font-semibold">
                            Mode Hibrida (AI + DND)
                          </div>
                          <p className="text-muted-foreground mt-0.5 text-xs">
                            AI mendeteksi momen kesiapan kognitif Anda dalam
                            batas waktu aktif.
                          </p>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-3 rounded-xl p-3 ${insetSurface} cursor-pointer transition-all ${
                          schedulerMode === 'fixed'
                            ? 'ring-primary bg-primary/5 ring-1'
                            : 'hover:bg-muted/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="scheduler_mode"
                          value="fixed"
                          checked={schedulerMode === 'fixed'}
                          onChange={() => setSchedulerMode('fixed')}
                          className="accent-primary mt-1 h-4 w-4 cursor-pointer"
                        />
                        <div>
                          <div className="text-sm font-semibold">
                            Mode Jam Tetap (Fixed)
                          </div>
                          <p className="text-muted-foreground mt-0.5 text-xs">
                            Interaksi dikonsentrasikan hanya pada rentang jam
                            aktif Anda.
                          </p>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-3 rounded-xl p-3 ${insetSurface} cursor-pointer transition-all ${
                          schedulerMode === 'adaptive'
                            ? 'ring-primary bg-primary/5 ring-1'
                            : 'hover:bg-muted/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="scheduler_mode"
                          value="adaptive"
                          checked={schedulerMode === 'adaptive'}
                          onChange={() => setSchedulerMode('adaptive')}
                          className="accent-primary mt-1 h-4 w-4 cursor-pointer"
                        />
                        <div>
                          <div className="text-sm font-semibold">
                            Mode Adaptif Dinamis
                          </div>
                          <p className="text-muted-foreground mt-0.5 text-xs">
                            Penjadwalan dinamis menyesuaikan tren refleksi dan
                            retensi memori.
                          </p>
                        </div>
                      </label>
                    </div>

                    {/* Input Jam Aktif & DND */}
                    <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
                      <div className="bg-muted/40 space-y-2 rounded-xl border p-3">
                        <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold">
                          <Clock className="size-3.5" />
                          <span>Rentang Jam Aktif Belajar</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label
                              htmlFor="active-start"
                              className="text-[11px]"
                            >
                              Mulai
                            </Label>
                            <Input
                              id="active-start"
                              type="time"
                              value={activeStartTime}
                              onChange={(e) =>
                                setActiveStartTime(e.target.value)
                              }
                              disabled={saving}
                              className="mt-1 h-8 text-xs"
                            />
                          </div>
                          <div>
                            <Label htmlFor="active-end" className="text-[11px]">
                              Selesai
                            </Label>
                            <Input
                              id="active-end"
                              type="time"
                              value={activeEndTime}
                              onChange={(e) => setActiveEndTime(e.target.value)}
                              disabled={saving}
                              className="mt-1 h-8 text-xs"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="bg-muted/40 space-y-2 rounded-xl border p-3">
                        <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold">
                          <BellOff className="size-3.5" />
                          <span>Rentang Jam DND (Istirahat)</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label htmlFor="dnd-start" className="text-[11px]">
                              Mulai
                            </Label>
                            <Input
                              id="dnd-start"
                              type="time"
                              value={dndStartTime}
                              onChange={(e) => setDndStartTime(e.target.value)}
                              disabled={saving}
                              className="mt-1 h-8 text-xs"
                            />
                          </div>
                          <div>
                            <Label htmlFor="dnd-end" className="text-[11px]">
                              Selesai
                            </Label>
                            <Input
                              id="dnd-end"
                              type="time"
                              value={dndEndTime}
                              onChange={(e) => setDndEndTime(e.target.value)}
                              disabled={saving}
                              className="mt-1 h-8 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <div className="flex justify-end border-t pt-4 print:hidden">
                    <Button
                      type="submit"
                      disabled={saving || !dirty}
                      className="min-w-44 gap-2"
                    >
                      {saving ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          <span>Menyimpan...</span>
                        </>
                      ) : (
                        <span>Simpan Perubahan</span>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </form>

            {/* Storage Vault & Account Section */}
            <Card className={glassCard}>
              <CardContent className="space-y-4 pt-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="bg-muted text-primary flex h-10 w-10 items-center justify-center rounded-xl">
                      <Database className="size-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold">
                        Brankas Data (Knowledge Vault)
                      </h2>
                      <p className="text-muted-foreground text-xs">
                        Dokumen dan artefak referensi untuk penalaran RAG Hermes
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    text-embedding-3-small
                  </Badge>
                </div>

                <div className="space-y-2 pt-2 text-sm">
                  <div className="text-muted-foreground flex justify-between text-xs">
                    <span>Dokumen Terindeks</span>
                    <span>
                      {summary?.stats.indexedDocuments ?? 0} Dokumen •{' '}
                      {summary?.stats.indexedChunks ?? 0} Chunks
                    </span>
                  </div>
                </div>

                {/* Real Documents List */}
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {summaryLoading ? (
                    <div className="text-muted-foreground p-4 text-center text-xs">
                      Memuat daftar dokumen brankas...
                    </div>
                  ) : summary?.sources && summary.sources.length > 0 ? (
                    summary.sources.map((doc) => (
                      <div
                        key={doc.id}
                        className={`flex items-center justify-between p-3 ${insetSurface} rounded-xl text-xs`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileText className="text-primary size-4 shrink-0" />
                          <span className="max-w-xs truncate font-medium">
                            {doc.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant="secondary" className="text-[10px]">
                            {doc.chunkCount} Chunks
                          </Badge>
                          <Badge
                            variant={
                              doc.status === 'indexed' ? 'outline' : 'secondary'
                            }
                            className="text-[10px] capitalize"
                          >
                            {doc.status}
                          </Badge>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div
                      className={`text-muted-foreground p-4 text-center text-xs ${insetSurface} rounded-xl`}
                    >
                      Belum ada dokumen yang diunggah ke Brankas Data.
                    </div>
                  )}
                </div>

                {/* Vault & Account Action Buttons */}
                <div className="flex flex-col gap-3 pt-2 sm:flex-row print:hidden">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setVaultDrawerOpen(true)}
                    className="flex-1 gap-2"
                  >
                    <FolderLock className="size-4" />
                    <span>Kelola Brankas</span>
                  </Button>

                  <Button
                    type="button"
                    variant="destructive"
                    onClick={handleSignOut}
                    disabled={signingOut}
                    className="flex-1 gap-2"
                  >
                    {signingOut ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <LogOut className="size-4" />
                    )}
                    <span>Keluar (Logout)</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </main>
        </div>
      </section>

      {/* Dynamic Knowledge Vault Drawer */}
      <BrainKnowledgeVaultDrawer
        isOpen={vaultDrawerOpen}
        onClose={() => setVaultDrawerOpen(false)}
      />
    </>
  );
}

export function ProfileForm() {
  const { user, learner, learnerLoading, refreshLearner, signOut } = useAuth();

  // Skeleton Loader State
  if (learnerLoading && !learner) {
    return (
      <div className="max-w-6xl animate-pulse space-y-8">
        <div className="bg-muted h-10 w-72 rounded-xl" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="bg-muted/60 h-96 rounded-2xl" />
          <div className="space-y-6 lg:col-span-2">
            <div className="bg-muted/60 h-48 rounded-2xl" />
            <div className="bg-muted/60 h-48 rounded-2xl" />
            <div className="bg-muted/60 h-64 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  // Missing or Unauthenticated Learner
  if (!learner) {
    return (
      <div className="bg-card mx-auto my-12 max-w-md space-y-4 rounded-2xl border p-8 text-center">
        <div className="bg-destructive/10 text-destructive mx-auto flex h-12 w-12 items-center justify-center rounded-full">
          <UserIcon className="size-6" />
        </div>
        <h2 className="text-lg font-bold">Profil Belum Ditemukan</h2>
        <p className="text-muted-foreground text-sm">
          Sesi pembelajar belum siap atau terjadi kendala memuat data.
        </p>
        <Button
          onClick={() => refreshLearner()}
          variant="outline"
          className="gap-2"
        >
          <RefreshCw className="size-4" />
          <span>Coba Muat Ulang</span>
        </Button>
      </div>
    );
  }

  // Key on learner.id ensures state resets smoothly when learner identity changes
  return (
    <ProfileFormContent
      key={learner.id}
      user={user}
      learner={learner}
      refreshLearner={refreshLearner}
      signOut={signOut}
    />
  );
}
