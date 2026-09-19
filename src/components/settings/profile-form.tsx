'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Loader2,
  User,
  Settings,
  Download,
  Sparkles,
  BellOff,
  Database,
  ArrowUpRight,
  FileText,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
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
} from '@/components/ui/select';

export function ProfileForm() {
  const { user, learner, refreshProfile, refreshLearner } = useAuth();
  const supabase = createClient();

  const [displayName, setDisplayName] = useState('');
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (learner) {
      setDisplayName(learner.display_name);
      setTimezone(learner.timezone);
    }
  }, [learner]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !learner) return;

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      toast.error('Display name is required');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from('learners')
        .update({ display_name: trimmedName, timezone })
        .eq('id', learner.id);

      if (error) {
        throw new Error(`Save failed: ${error.message}`);
      }

      await refreshProfile();
      await refreshLearner();
      toast.success('Profile saved');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const dirty =
    !!learner &&
    (displayName.trim() !== learner.display_name || timezone !== learner.timezone);

  const initial =
    (displayName || learner?.display_name || user?.email || 'U')
      .charAt(0)
      .toUpperCase();

  return (
    <section className="max-w-6xl space-y-8">
      {/* Header */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <a
            href="/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-muted text-muted-foreground hover:text-foreground transition-all text-sm font-medium"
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
          </a>
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
            <span>Sistem Kognitif Aktif v2.4</span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-primary">
              Pusat Kendali Diri & Profil
            </h1>
            <Badge variant="secondary" className="text-xs">/profile</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Update identitas pembelajar, timezone, dan konfigurasi pembelajaran
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Sidebar */}
        <aside className="lg:col-span-1 space-y-6">
          {/* Identity Card */}
          <Card className={glassCard}>
            <CardContent className="space-y-4 pt-6">
              <div className="flex flex-col items-center text-center">
                <div className="relative">
                  <div className="w-24 h-24 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-3xl font-bold shadow-md">
                    {initial}
                  </div>
                </div>
                <h3 className="text-lg font-semibold mt-3">
                  {learner?.display_name || user?.email}
                </h3>
                <div className="flex items-center gap-2 mt-2">
                  <Badge variant="secondary" className="text-xs">
                    <User className="size-3 mr-1" />
                    Learner
                  </Badge>
                  <span className="text-xs text-muted-foreground">•</span>
                  <Badge
                    variant="secondary"
                    className="text-xs bg-secondary/20 text-secondary"
                  >
                    <span>Praktisi Nglakoni</span>
                    <span className="ml-1">🛠️</span>
                  </Badge>
                </div>
              </div>

              <div className="space-y-2 text-left">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-muted-foreground uppercase tracking-wider">
                    Target Utama
                  </span>
                  <Button variant="ghost" className="size-8 p-0">
                    <Settings className="size-4" />
                  </Button>
                </div>
                <p className="text-sm italic text-muted-foreground">
                  &ldquo;Membangun Agentic AI mandiri dengan FastAPI &amp; Next.js&rdquo;
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Stats */}
          <Card className={glassCard}>
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">
                  Indikator Ketekunan
                </h3>
                <span className="text-xs text-muted-foreground">Minggu ke-7</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className={`${insetSurface} p-3 rounded-xl`}>
                  <div className="text-xs text-muted-foreground">Karya Fisik</div>
                  <div className="text-xl font-bold mt-1">12</div>
                  <div className="text-xs text-secondary font-medium">Tuntas</div>
                </div>
                <div className={`${insetSurface} p-3 rounded-xl`}>
                  <div className="text-xs text-muted-foreground">Retensi</div>
                  <div className="text-xl font-bold mt-1">82%</div>
                  <div className="text-xs text-secondary font-medium">Ebbinghaus</div>
                </div>
                <div className={`${insetSurface} p-3 rounded-xl`}>
                  <div className="text-xs text-muted-foreground">Streak</div>
                  <div className="text-xl font-bold mt-1">14 Hari</div>
                  <div className="text-xs text-secondary font-medium">Stabil</div>
                </div>
                <div className={`${insetSurface} p-3 rounded-xl`}>
                  <div className="text-xs text-muted-foreground">Layar</div>
                  <div className="text-xl font-bold mt-1">2j 15m</div>
                  <div className="text-xs text-muted-foreground">Sadar</div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Button variant="default" className="w-full">
            <Download className="size-4" />
            Cetak Portofolio (PDF)
          </Button>
        </aside>

        {/* Right Content */}
        <main className="lg:col-span-2 space-y-6">
          {/* AI Chat & Persona */}
          <Card className={glassCard}>
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-primary">
                  <Sparkles className="size-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Sesi Chat & Persona AI</h2>
                  <p className="text-xs text-muted-foreground">
                    Metode panduan berpikir dalam dialog sokratis
                  </p>
                </div>
              </div>

              <div className="text-xs text-muted-foreground bg-secondary/20 p-3 rounded-xl">
                <span>💡</span> Pemilihan persona AI kini dikelola langsung di{' '}
                <strong>Halaman Chat Web</strong> agar adaptif dengan konteks materi
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-secondary/20 p-3 rounded-xl">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-2xl">🏛️</span>
                    <Badge variant="secondary" className="text-xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                      Aktif
                    </Badge>
                  </div>
                  <h4 className="text-sm font-semibold">Sokratis</h4>
                  <p className="text-xs text-muted-foreground mt-1">
                    Pamong Bijak - Dialektika mendalam
                  </p>
                </div>
                <div className={`${insetSurface} p-3 rounded-xl`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-2xl">😄</span>
                    <span className="text-xs text-muted-foreground">Tersedia</span>
                  </div>
                  <h4 className="text-sm font-semibold">Santai</h4>
                  <p className="text-xs text-muted-foreground mt-1">
                    Teman Ngopi - Analogi kasual
                  </p>
                </div>
                <div className={`${insetSurface} p-3 rounded-xl`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-2xl">😏</span>
                    <span className="text-xs text-muted-foreground">Tersedia</span>
                  </div>
                  <h4 className="text-sm font-semibold">Sarkas</h4>
                  <p className="text-xs text-muted-foreground mt-1">
                    Coach Pedas - Tough love
                  </p>
                </div>
              </div>

              <Button variant="outline" className="w-full justify-between">
                <span>Buka Halaman Chat Web</span>
                <ArrowUpRight className="size-4" />
              </Button>
            </CardContent>
          </Card>

          {/* DND & Scheduling */}
          <Card className={glassCard}>
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-primary">
                  <BellOff className="size-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">
                    Penjadwalan Etis & WhatsApp DND
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Lindungi ritme sirkadian
                  </p>
                </div>
              </div>

              <div className="bg-tertiary/20 p-3 rounded-xl flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-tertiary flex items-center justify-center text-white">
                  <span className="text-xl">🌙</span>
                </div>
                <div>
                  <div className="text-sm font-semibold">
                    Jam Bebas Gangguan: 22:00 - 07:00 WIB
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Notifikasi otomatis ditahan agar istirahat biologis terjaga
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className={`flex items-start gap-3 p-3 rounded-xl ${insetSurface} hover:bg-secondary/20 transition-all cursor-pointer`}>
                  <input
                    type="radio"
                    name="schedule_mode"
                    value="hybrid"
                    defaultChecked
                    className="mt-1 accent-primary w-4 h-4"
                  />
                  <div>
                    <div className="text-sm font-semibold">Mode Hibrida (AI + DND)</div>
                    <p className="text-xs text-muted-foreground mt-1">
                      AI mendeteksi momen kesiapan kognitif Anda
                    </p>
                  </div>
                </label>
                <label className={`flex items-start gap-3 p-3 rounded-xl ${insetSurface} hover:bg-secondary/20 transition-all cursor-pointer`}>
                  <input
                    type="radio"
                    name="schedule_mode"
                    value="fixed"
                    className="mt-1 accent-primary w-4 h-4"
                  />
                  <div>
                    <div className="text-sm font-semibold">Mode Jam Tetap</div>
                    <p className="text-xs text-muted-foreground mt-1">
                      19:00 - 21:00 WIB
                    </p>
                  </div>
                </label>
              </div>
            </CardContent>
          </Card>

          {/* Profile Form */}
          <Card className={glassCard}>
            <CardContent className="space-y-4 pt-6">
              <div className="space-y-4">
                <div>
                  <Label htmlFor="display-name">Display Name</Label>
                  <Input
                    id="display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nama untuk profil"
                    disabled={saving}
                  />
                </div>

                <div>
                  <Label htmlFor="timezone">Timezone</Label>
                  <Select
                    value={timezone}
                    onValueChange={(value: string | null) =>
                      value && setTimezone(value)
                    }
                  >
                    <SelectTrigger id="timezone">
                      <span>Timezone</span>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Asia/Jakarta">Jakarta (WIB)</SelectItem>
                      <SelectItem value="Asia/Singapore">Singapore (SGT)</SelectItem>
                      <SelectItem value="Australia/Sydney">
                        Sydney (AEST)
                      </SelectItem>
                      <SelectItem value="Europe/London">London (GMT)</SelectItem>
                      <SelectItem value="America/New_York">
                        New York (EST)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" onClick={onSubmit} disabled={saving || !dirty}>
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
              </div>
            </CardContent>
          </Card>

          {/* Storage Vault */}
          <Card className={glassCard}>
            <CardContent className="space-y-4 pt-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-primary">
                  <Database className="size-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Brankas Data</h2>
                  <p className="text-xs text-muted-foreground">
                    Basis pengetahuan untuk RAG
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span>Kapasitas</span>
                  <span>2.4 MB / 50 MB</span>
                </div>
                <div className={`h-2 ${insetSurface} rounded-full overflow-hidden`}>
                  <div
                    className="h-full bg-secondary rounded-full"
                    style={{ width: '4.8%' }}
                  />
                </div>
                <div className="text-xs text-muted-foreground">
                  12 Dokumen Terindeks • text-embedding-3-small
                </div>
              </div>

              <div className="space-y-2">
                <div className={`flex items-center justify-between p-3 ${insetSurface} rounded-xl`}>
                  <div className="flex items-center gap-2">
                    <FileText className="size-4 text-secondary" />
                    <span className="text-sm">Buku_MLOps_2026.pdf</span>
                  </div>
                  <Badge variant="secondary">8 Chunks</Badge>
                </div>
                <div className={`flex items-center justify-between p-3 ${insetSurface} rounded-xl`}>
                  <div className="flex items-center gap-2">
                    <FileText className="size-4 text-secondary" />
                    <span className="text-sm">Dokumentasi_FastAPI.pdf</span>
                  </div>
                  <Badge variant="secondary">4 Chunks</Badge>
                </div>
              </div>

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1">
                  <span>Reset Memori</span>
                </Button>
                <Button variant="destructive" className="flex-1">
                  <span>Logout</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </main>
      </div>
    </section>
  );
}
