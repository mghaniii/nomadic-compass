'use client';
import { useState } from 'react';
import Link from 'next/link';
import {
  Globe,
  Languages,
  Moon,
  Pencil,
  Plus,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { toast } from '@/components/ui/app-toast';
import { loadTags, TAG_KEY, saveList } from './learning-preferences';
import {
  stack,
  panel,
  primary,
  secondary,
  muted,
  divider,
  heading,
  field,
  tones,
  QuietHours,
} from './settings-ui';

const colors = [tones.green, tones.blue, tones.purple, tones.amber, tones.pink];

export function FieldsAndTagsPanel() {
  const { learner } = useAuth();
  const [tags, setTags] = useState(loadTags);
  const [draft, setDraft] = useState('');
  function persist(next: string[]) {
    if (!saveList(TAG_KEY, next)) {
      toast.error('Tag gagal disimpan. Periksa izin penyimpanan browser.');
      return false;
    }
    setTags(next);
    return true;
  }
  const preferences = [
    {
      icon: Sparkles,
      color: tones.purple,
      label: 'Persona AI',
      value: learner?.persona_mode,
    },
    {
      icon: Globe,
      color: tones.blue,
      label: 'Zona waktu',
      value: learner?.timezone,
    },
    {
      icon: Languages,
      color: tones.green,
      label: 'Bahasa',
      value:
        learner?.locale === 'id-ID'
          ? 'Bahasa Indonesia (id-ID)'
          : learner?.locale,
    },
    {
      icon: Moon,
      color: tones.amber,
      label: 'Jam bebas gangguan',
      value: <QuietHours learner={learner} />,
    },
  ];
  return (
    <div className={stack}>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={heading}>Topik fokus</h2>
            <p className={muted + ' mt-1.5'}>
              Kelola tag topik belajarmu untuk Dialog Sokratis di perangkat ini.
            </p>
          </div>
          <span
            aria-live="polite"
            className={
              tones.green +
              ' rounded-full px-3 py-1.5 text-[13px] font-semibold'
            }
          >
            {tags.length} tag aktif
          </span>
        </div>
        <div className="my-[26px] flex flex-wrap gap-3">
          {!tags.length && (
            <p className={muted}>
              Belum ada tag. Tambahkan topik fokus di bawah.
            </p>
          )}
          {tags.map((tag, index) => (
            <span
              key={tag}
              className={
                colors[index % 5] +
                ' flex min-h-[41px] max-w-full items-center gap-2.5 rounded-[10px] pr-1.5 pl-3.5 text-sm font-semibold'
              }
            >
              <Tag size={15} className="shrink-0" />
              <span className="wrap-anywhere">{tag}</span>
              <button
                type="button"
                className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-black/5"
                aria-label={'Hapus ' + tag}
                onClick={() => persist(tags.filter((t) => t !== tag))}
              >
                <X size={15} />
              </button>
            </span>
          ))}
        </div>
        <form
          className="flex flex-wrap gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const tag = draft.trim();
            if (!tag) return toast.error('Masukkan topik fokus.');
            if (tags.some((t) => t.toLowerCase() === tag.toLowerCase()))
              return toast.error('Tag sudah ada');
            if (persist([...tags, tag])) setDraft('');
          }}
        >
          <label className="relative min-w-0 flex-1 basis-48">
            <Tag className="absolute top-3.5 left-4 text-[#748480]" size={17} />
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={40}
              required
              aria-label="Topik fokus"
              placeholder="Tambah topik fokus..."
              className={field + ' pl-11!'}
            />
          </label>
          <button className={primary}>
            <Plus size={18} />
            Tambah tag
          </button>
        </form>
      </section>
      <section className={panel}>
        <div className="mb-[26px] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={heading}>Preferensi belajar</h2>
            <p className={muted + ' mt-1.5'}>
              Pengaturan yang digunakan bersama topik fokus kamu.
            </p>
          </div>
          <Link href="/settings?tab=profile" className={secondary}>
            <Pencil size={16} />
            Edit profil
          </Link>
        </div>
        <dl className="grid @2xl:grid-cols-2">
          {preferences.map(({ icon: Icon, color, label, value }) => (
            <div
              key={label}
              className={
                divider +
                ' grid grid-cols-[44px_1fr] items-center gap-x-3.5 gap-y-1 border-t py-5 last:pb-1 @2xl:py-6 @2xl:[&:nth-last-child(2)]:pb-1'
              }
            >
              <dt className="contents">
                <span
                  className={
                    color +
                    ' row-span-2 grid size-11 place-items-center rounded-xl'
                  }
                >
                  <Icon size={21} />
                </span>
                <span className={muted}>{label}</span>
              </dt>
              <dd className="font-semibold first-letter:uppercase">
                {value || '—'}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
