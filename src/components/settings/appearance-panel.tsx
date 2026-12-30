'use client';
import { useState } from 'react';
import {
  AlignLeft,
  Bell,
  Check,
  Clock,
  Cloud,
  Laptop,
  Mail,
  Moon,
  Sun,
  Wind,
} from 'lucide-react';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/supabase/client';
import { toast } from '@/components/ui/app-toast';
import {
  stack,
  panel,
  muted,
  heading,
  divider,
  primary,
  field,
  notice,
  tones,
} from './settings-ui';

const modes = [
  ['light', 'Terang', Sun],
  ['dark', 'Gelap', Moon],
  ['system', 'Ikuti sistem', Laptop],
] as const;
const colors = [
  ['emerald', 'Hijau zamrud', '#00896a'],
  ['cobalt', 'Biru kobalt', '#1977da'],
  ['violet', 'Nila', '#574ada'],
  ['orchid', 'Ungu anggrek', '#9948c8'],
  ['rose', 'Merah muda', '#cd468e'],
  ['coral', 'Koral', '#ed644b'],
  ['amber', 'Kuning ambar', '#d68a18'],
  ['slate', 'Abu kebiruan', '#53657a'],
] as const;

function Preview({ dark }: { dark: boolean }) {
  return (
    <div
      className={
        'absolute inset-0 px-[5.5%] pt-[4.5%] ' +
        (dark ? 'bg-[#425551]' : 'bg-[#e9f0ef]')
      }
    >
      <div
        className={
          'flex h-full rounded-t-[10px] shadow-md ' +
          (dark ? 'bg-[#1c2e2b]' : 'bg-white')
        }
      >
        <div
          className={
            'w-[22%] space-y-[12%] border-r p-[3%] ' +
            (dark ? 'border-[#3a514c]' : 'border-[#dae6e2]')
          }
        >
          <div
            className={
              'aspect-square w-1/4 rounded-full ' +
              (dark ? 'bg-[#60cfb0]' : 'bg-[#148f69]')
            }
          />
          <div
            className={
              'h-[10%] rounded-full ' + (dark ? 'bg-[#29735d]' : 'bg-[#d7f3e9]')
            }
          />
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className={
                'h-[5%] rounded-full ' +
                (dark ? 'bg-[#384d48]' : 'bg-[#dce6e4]')
              }
            />
          ))}
        </div>
        <div className="flex flex-1 flex-col gap-[10%] px-[4.5%] pt-[4%]">
          <div className="flex h-[11%] items-center justify-between">
            <span
              className={
                'h-1/2 w-2/5 rounded-full ' +
                (dark ? 'bg-[#384d48]' : 'bg-[#dce6e4]')
              }
            />
            <span
              className={
                'aspect-square h-full rounded-full ' +
                (dark ? 'bg-[#29735d]' : 'bg-[#d7f3e9]')
              }
            />
          </div>
          <div
            className={
              'h-[36%] rounded-md bg-[#e2f5ee] ' + (dark ? 'brightness-60' : '')
            }
          >
            <div className="h-full bg-[url('/settings-lake.svg')] [mask-image:linear-gradient(to_right,transparent_15%,black_70%)] bg-size-[100%_100%]" />
          </div>
          <div className="grid flex-1 grid-cols-3 gap-1.5">
            {[1, 2, 3].map((i) => (
              <span
                key={i}
                className={
                  'rounded-t ' + (dark ? 'bg-[#2e403b]' : 'bg-[#f0f4f3]')
                }
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ReleaseInterest() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(
    Boolean(user?.user_metadata?.appearance_release_email)
  );
  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    setBusy(true);
    try {
      const { error } = await createClient().auth.updateUser({
        data: { appearance_release_email: email },
      });
      if (error) throw error;
      setSaved(true);
    } catch {
      toast.error('Permintaan gagal disimpan. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={notice}>
      <span className="grid size-11 place-items-center rounded-xl bg-[#d1f1e5] text-emerald-700">
        <Bell size={21} />
      </span>
      <div className="flex-1 basis-52">
        <h3 className="font-semibold">Beri tahu saat tersedia</h3>
        <p className={muted + ' mt-1'} aria-live="polite">
          {saved
            ? 'Permintaan pemberitahuan tersimpan di akunmu.'
            : 'Daftarkan email untuk kabar rilis sinkronisasi cloud.'}
        </p>
      </div>
      {!saved && (
        <form
          onSubmit={register}
          className="flex min-w-0 flex-1 basis-80 flex-wrap gap-3"
        >
          <label className="relative min-w-0 flex-1 basis-40">
            <Mail
              className="absolute top-3.5 left-3.5 text-[#748480]"
              size={17}
            />
            <input
              name="email"
              required
              maxLength={254}
              type="email"
              aria-label="Email kamu"
              placeholder="Email kamu"
              className={field + ' pl-11!'}
            />
          </label>
          <button className={primary} disabled={busy}>
            {busy ? 'Menyimpan…' : 'Beri tahu saya'}
          </button>
        </form>
      )}
    </section>
  );
}
function displayOption(key: 'density' | 'motion', value: string) {
  document.documentElement.dataset[key] = value;
  try {
    localStorage.setItem('wacrm.' + key, value);
  } catch {
    toast.error('Pilihan hanya berlaku sampai halaman dimuat ulang.');
  }
}
export function AppearancePanel() {
  const { theme, setTheme, mode, setMode, systemMode } = useTheme();
  const [compact, setCompact] = useState(
    () =>
      typeof document !== 'undefined' &&
      document.documentElement.dataset.density === 'compact'
  );
  const [reduced, setReduced] = useState(
    () =>
      typeof document !== 'undefined' &&
      document.documentElement.dataset.motion === 'reduced'
  );
  const selected = systemMode ? 'system' : mode;
  const rows = [
    {
      icon: AlignLeft,
      tone: tones.blue,
      title: 'Kepadatan tampilan',
      text: 'Atur jarak antarelemen di halaman pengaturan.',
      control: (
        <div className="flex rounded-[10px] bg-[#f0f4f3] p-1 dark:bg-black/25">
          {['Kompak', 'Nyaman'].map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={compact === (i === 0)}
              className="min-h-9 rounded-lg px-4 text-sm font-medium aria-pressed:bg-white aria-pressed:text-[#006b51] aria-pressed:shadow-sm"
              onClick={() => {
                setCompact(i === 0);
                displayOption('density', i ? 'comfortable' : 'compact');
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ),
    },
    {
      icon: Wind,
      tone: tones.purple,
      title: 'Kurangi gerakan',
      text: 'Batasi animasi dan transisi di halaman.',
    },
    {
      icon: Cloud,
      tone: tones.green,
      title: 'Sinkronisasi cloud',
      text: 'Gunakan preferensi yang sama di semua perangkat. Segera hadir.',
    },
  ];
  return (
    <div className={stack}>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={heading}>Personalisasi tampilan</h2>
            <p className={muted + ' mt-1.5'}>
              Pratinjau pilihan tema, warna, dan tata letak untuk ruang
              belajarmu.
            </p>
          </div>
          <span
            title="Sinkronisasi cloud segera hadir"
            className={
              tones.amber +
              ' flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold'
            }
          >
            <Clock size={15} />
            Segera hadir
          </span>
        </div>
        <div className="mt-6 grid gap-3 @xl:grid-cols-3 @3xl:gap-5">
          {modes.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={selected === id}
              onClick={() => setMode(id)}
              className={
                divider +
                ' flex items-center gap-3 rounded-[14px] border p-2.5 text-[15px] font-semibold aria-pressed:border-[var(--settings-accent)] aria-pressed:ring aria-pressed:ring-[var(--settings-accent)] @xl:block'
              }
            >
              <div
                aria-hidden="true"
                className="relative aspect-[2.2] w-1/3 shrink-0 overflow-hidden rounded-lg @xl:w-full"
              >
                <Preview dark={id === 'dark'} />
                {id === 'system' && (
                  <div className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">
                    <Preview dark />
                  </div>
                )}
              </div>
              <span
                className={
                  'flex flex-wrap items-center gap-2 @xl:mt-3.5 @xl:mb-1 @xl:ml-1 ' +
                  (selected === id
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : '')
                }
              >
                <Icon size={18} />
                {label}
                <span
                  className={
                    'size-[18px] rounded-full ' +
                    (selected === id
                      ? 'border-[5px] border-[#008967] bg-white'
                      : 'border border-[#c5d4d0]')
                  }
                />
              </span>
            </button>
          ))}
        </div>
        <div
          className={
            divider +
            ' mt-[26px] flex flex-wrap items-center justify-between gap-4 border-t pt-6'
          }
        >
          <div>
            <h3 className="font-semibold">Warna aksen</h3>
            <p className={muted + ' mt-1'}>
              {colors.find(([id]) => id === theme)?.[1]}
            </p>
          </div>
          <div className="flex flex-wrap gap-4 p-1">
            {colors.map(([id, name, swatch]) => (
              <button
                key={id}
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={theme === id}
                onClick={() => setTheme(id)}
                style={{ backgroundColor: swatch, outlineColor: swatch }}
                className="grid size-8 place-items-center rounded-full text-white outline-offset-3 aria-pressed:outline-2"
              >
                {theme === id && <Check size={18} />}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section
        className={
          panel + ' divide-y divide-[#dfe8e5] py-1! dark:divide-white/10'
        }
      >
        {rows.map(({ icon: Icon, tone, title, text, control }, i) => (
          <div
            key={title}
            className="settings-row flex min-h-[90px] flex-wrap items-center gap-4 py-4"
          >
            <span
              className={
                tone + ' grid size-11 shrink-0 place-items-center rounded-xl'
              }
            >
              <Icon size={21} />
            </span>
            <div className="flex-1 basis-36">
              <h3 className="font-semibold">{title}</h3>
              <p className={muted + ' mt-1'}>{text}</p>
            </div>
            {control ?? (
              <button
                type="button"
                disabled={i === 2}
                role="switch"
                aria-label={title}
                aria-checked={i === 1 && reduced}
                onClick={() => {
                  setReduced(!reduced);
                  displayOption('motion', reduced ? 'normal' : 'reduced');
                }}
                className="group flex h-[26px] w-11 items-center rounded-full bg-[#cddbd7] px-[3px] disabled:cursor-not-allowed aria-checked:bg-emerald-700"
              >
                <span className="size-5 rounded-full bg-white shadow transition-transform group-aria-checked:translate-x-[18px]" />
              </button>
            )}
          </div>
        ))}
      </section>
      <ReleaseInterest />
    </div>
  );
}
