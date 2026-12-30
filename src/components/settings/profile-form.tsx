'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ChartNoAxesColumn,
  Clock,
  Database,
  Download,
  MessageSquareText,
  Pencil,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth, type Learner } from '@/hooks/use-auth';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { toast } from '@/components/ui/app-toast';
import {
  SUPPORTED_TIMEZONES,
  normalizeTimeToHHmm,
} from '@/lib/settings/profile-schema';
import { ROLE_META } from './role-meta';
import {
  panel,
  stack,
  card,
  divider,
  muted,
  field,
  primary,
  secondary,
  PanelTitle,
  tones,
} from './settings-ui';

const Vault = dynamic(
  () =>
    import('@/components/horizon/brain-knowledge-vault-drawer').then(
      (m) => m.BrainKnowledgeVaultDrawer
    ),
  { ssr: false }
);
type Summary = {
  stats: {
    verifiedProofs: number;
    averageRetention: number;
    streakDays: number;
    indexedDocuments: number;
    indexedChunks: number;
  };
  activeTopic: { id: string | null; title: string; targetOutcome: string };
};
const modes = [
  ['hybrid', 'Hibrida', 'AI memilih waktu belajar di luar jam istirahat.'],
  ['fixed', 'Jam tetap', 'Gunakan jadwal belajar yang kamu tentukan.'],
  [
    'adaptive',
    'Adaptif',
    'Sesuaikan jadwal dengan refleksi dan retensi belajar.',
  ],
] as const;
const personas = [
  ['sokratis', 'Sokratis', 'Reflektif'],
  ['santai', 'Santai', 'Kasual'],
  ['sarkas', 'Sarkas', 'Tegas'],
] as const;
const selected =
  'border-[#009872] bg-[#e1f6ee] text-[#00785b] dark:bg-emerald-900/40 dark:text-emerald-300';

function ProfileSummary({ learner }: { learner: Learner }) {
  const { user, profile, accountRole } = useAuth();
  const role = accountRole ? ROLE_META[accountRole] : null;
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    if (open) return;
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch('/api/horizon/profile/summary', {
          cache: 'no-store',
          signal: controller.signal,
        });
        const json = await response.json();
        if (!response.ok || !json.success || !json.data?.stats)
          throw new Error();
        if (!controller.signal.aborted) {
          setSummary(json.data);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void read();
    return () => controller.abort();
  }, [open, revision]);
  const name = learner.display_name || profile?.full_name || 'Pembelajar';
  const stats = summary?.stats;
  const topic = summary?.activeTopic;
  const metrics = [
    ['Karya selesai', stats?.verifiedProofs],
    ['Retensi', stats && stats.averageRetention + '%'],
    ['Hari beruntun', stats && stats.streakDays + ' hari'],
    ['Dokumen', stats?.indexedDocuments],
  ];
  return (
    <aside className={stack + ' content-start'}>
      <section className={card + ' overflow-hidden'}>
        <div className="h-[130px] bg-[#e2f5ee]">
          <div className="h-full bg-[url('/settings-lake.svg')] [mask-image:linear-gradient(to_right,transparent,black_75%)] bg-size-[155%_100%] bg-right" />
        </div>
        <div className="px-6 pb-[22px]">
          <Avatar className="-mt-[50px] mb-4 size-[76px] border-4 border-white shadow-md">
            {profile?.avatar_url && (
              <AvatarImage src={profile.avatar_url} alt="" />
            )}
            <AvatarFallback className="bg-linear-to-br from-[#10af82] to-[#00664e] text-[30px] font-bold text-white">
              {name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight wrap-anywhere">
              {name}
            </h2>
            {role && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#f8d888] bg-[#fff5db] px-2 py-0.5 text-xs font-medium text-[#965e00]">
                <role.icon size={14} />
                {role.label}
              </span>
            )}
          </div>
          <p className={muted + ' mt-1 wrap-anywhere'}>
            {user?.email || profile?.email}
          </p>
          <span
            className={
              tones.green +
              ' mt-2 inline-block rounded-md px-2 py-1 text-xs font-medium'
            }
          >
            Pembelajar
          </span>
        </div>
        <div className={divider + ' border-t p-6'}>
          <div className="flex items-center justify-between font-semibold">
            Target utama
            <Link
              className="grid size-9 place-items-center rounded-lg hover:bg-black/5 print:hidden"
              aria-label="Atur target utama"
              href="/learning-paths"
            >
              <Pencil size={15} />
            </Link>
          </div>
          {failed ? (
            <button
              onClick={() => reload((v) => v + 1)}
              className="text-sm underline"
            >
              Gagal memuat ringkasan. Coba lagi
            </button>
          ) : (
            <p className={muted + ' wrap-anywhere'}>
              {topic?.title || 'Memuat target…'}
            </p>
          )}
          {topic?.id && (
            <p className="mt-2 text-sm wrap-anywhere">{topic.targetOutcome}</p>
          )}
        </div>
      </section>
      <section className={card + ' p-6'}>
        <PanelTitle icon={ChartNoAxesColumn} tone="blue">
          Indikator ketekunan
        </PanelTitle>
        <dl className="my-4 grid grid-cols-2 gap-2.5">
          {metrics.map(([label, value]) => (
            <div
              key={label}
              className="rounded-xl bg-[#f6f9f8] px-3 py-4 dark:bg-white/5"
            >
              <dt className="text-sm text-[#60716e] dark:text-slate-300">
                {label}
              </dt>
              <dd className="mt-1.5 text-[22px] font-bold">{value ?? '—'}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          className={secondary + ' mt-1 w-full print:hidden'}
          onClick={() => window.print()}
        >
          <Download size={17} />
          Cetak portofolio (PDF)
        </button>
      </section>
      <section className={card + ' p-6'}>
        <PanelTitle icon={Database} tone="amber">
          Brankas data
        </PanelTitle>
        <p className={muted + ' my-4'}>
          Simpan dokumen referensi untuk membantu Hermes memahami materi
          belajarmu.
        </p>
        <div
          className={
            divider +
            ' mb-5 flex flex-wrap justify-between gap-2 border-t pt-5 text-sm'
          }
        >
          <strong>{stats?.indexedDocuments ?? '—'} dokumen</strong>
          <span>{stats?.indexedChunks ?? '—'} potongan teks</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={secondary + ' w-full print:hidden'}
        >
          Kelola brankas
        </button>
      </section>
      {open && <Vault isOpen={open} onClose={() => setOpen(false)} />}
    </aside>
  );
}

function ProfileEditor({ learner }: { learner: Learner }) {
  const { refreshLearner } = useAuth();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(learner.scheduler_mode ?? 'hybrid');
  async function save(data: Record<string, unknown>) {
    setBusy(true);
    try {
      const response = await fetch('/api/horizon/learner', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await response.json();
      if (!response.ok || !json.success || !json.data)
        throw new Error(json.error || 'Perubahan gagal disimpan.');
      await refreshLearner(json.data);
      toast.success(
        'personaMode' in data
          ? 'Persona AI disimpan'
          : 'Profil dan jadwal disimpan'
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyimpan perubahan.'
      );
    } finally {
      setBusy(false);
    }
  }
  const ranges = [
    [
      'Jam belajar',
      'active',
      learner.active_start_time || '07:00',
      learner.active_end_time || '22:00',
    ],
    [
      'Jam istirahat',
      'dnd',
      learner.dnd_start_time || '22:00',
      learner.dnd_end_time || '07:00',
    ],
  ];
  return (
    <div className={stack + ' content-start print:hidden'}>
      <form
        className={panel}
        onSubmit={(e) => {
          e.preventDefault();
          void save(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <PanelTitle icon={User}>Identitas pembelajar</PanelTitle>
        <div className="mt-4 grid gap-5 text-sm font-medium @xl:grid-cols-2">
          <label className="min-w-0">
            Nama tampilan
            <input
              className={field + ' mt-2'}
              id="display-name"
              name="displayName"
              defaultValue={learner.display_name}
              maxLength={100}
              required
            />
          </label>
          <label className="min-w-0">
            Zona waktu
            <select
              className={field + ' mt-2'}
              name="timezone"
              defaultValue={learner.timezone}
              required
            >
              {SUPPORTED_TIMEZONES.map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </select>
          </label>
        </div>
        <div className={divider + ' my-6 border-t pt-6'}>
          <PanelTitle icon={Clock} tone="purple">
            Ritme belajar
          </PanelTitle>
          <fieldset className="mt-4 grid gap-2.5">
            <legend className="mb-2.5 text-sm font-medium">
              Mode penjadwalan
            </legend>
            {modes.map(([value, label, description]) => (
              <label
                key={value}
                className={
                  'flex cursor-pointer items-center gap-3 rounded-[10px] border p-3.5 text-sm ' +
                  (mode === value ? selected : divider)
                }
              >
                <input
                  name="schedulerMode"
                  type="radio"
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                  className="size-[18px] shrink-0 accent-[#008569]"
                />
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="mt-1 block text-[#60716e] dark:text-slate-300">
                    {description}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        </div>
        {ranges.map(([title, key, start, end]) => (
          <fieldset key={key} className="mt-6 min-w-0">
            <legend className="font-semibold">{title}</legend>
            {key === 'dnd' && (
              <p className={muted + ' mt-1.5'}>
                Notifikasi WhatsApp dan evaluasi dijeda selama jam ini.
              </p>
            )}
            <div className="mt-3.5 grid grid-cols-2 gap-3 text-sm font-medium @xl:gap-[22px]">
              {[start, end].map((time, i) => (
                <label key={i} className="min-w-0">
                  {i ? 'Selesai' : 'Mulai'}
                  <input
                    type="time"
                    name={key + (i ? 'EndTime' : 'StartTime')}
                    required
                    defaultValue={normalizeTimeToHHmm(time)}
                    className={
                      field + ' mt-2 px-2! @xl:px-3.5! dark:scheme-dark'
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <div className="mt-6 flex justify-end">
          <button type="submit" disabled={busy} className={primary}>
            Simpan perubahan
          </button>
        </div>
      </form>
      <section className={panel}>
        <PanelTitle icon={Sparkles} tone="purple">
          Persona AI
        </PanelTitle>
        <p className={muted + ' mt-4'}>
          Pilih gaya percakapan untuk Dialog Sokratis.
        </p>
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {personas.map(([id, name, desc]) => (
            <button
              key={id}
              type="button"
              aria-pressed={learner.persona_mode === id}
              disabled={busy}
              onClick={() => void save({ personaMode: id })}
              className={
                'rounded-[10px] border px-1 py-3 text-sm ' +
                (learner.persona_mode === id ? selected : divider)
              }
            >
              <strong>{name}</strong>
              <span className="mt-1 block text-[#60716e] dark:text-slate-300">
                {desc}
              </span>
            </button>
          ))}
        </div>
        <div className="mt-5 flex justify-end">
          <Link href="/inbox" className={secondary}>
            <MessageSquareText size={16} />
            Buka chat web
          </Link>
        </div>
      </section>
    </div>
  );
}
export function ProfileForm() {
  const { learner, learnerLoading, refreshLearner } = useAuth();
  if (!learner)
    return (
      <div className={panel}>
        {learnerLoading ? (
          'Memuat profil…'
        ) : (
          <>
            <p>Profil belum tersedia.</p>
            <button
              className={secondary + ' mt-4'}
              onClick={() => refreshLearner()}
            >
              Coba lagi
            </button>
          </>
        )}
      </div>
    );
  return (
    <div
      key={learner.id}
      className="grid items-start gap-6 @4xl:grid-cols-[minmax(275px,32%)_minmax(0,1fr)] print:block"
    >
      <ProfileSummary learner={learner} />
      <ProfileEditor learner={learner} />
    </div>
  );
}
