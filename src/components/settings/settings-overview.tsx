'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, Pencil } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/hooks/use-theme';
import { loadTags, loadTemplates } from './learning-preferences';
import { ROLE_META } from './role-meta';
import { SECTION_META, type SettingsSection } from './settings-sections';
import { loadStatus } from './whatsapp-status';

const groups = [
  { title: 'Akun', items: ['profile', 'security', 'appearance'] },
  { title: 'Ruang kerja', items: ['whatsapp', 'templates', 'fields'] },
] as const;

const colors = {
  profile: 'bg-[#e0f6ee] text-[#00795b]',
  security: 'bg-[#eaf0ff] text-[#2862e8]',
  appearance: 'bg-[#f1ebff] text-[#7540d6]',
  whatsapp: 'bg-[#def9e9] text-[#009d50]',
  templates: 'bg-[#fff3da] text-[#ab6200]',
  fields: 'bg-[#fceaf0] text-[#be3764]',
};

export function SettingsOverview({
  onSelect,
}: {
  onSelect: (id: SettingsSection) => void;
}) {
  const { user, learner, learnerLoading, profile, accountRole } = useAuth();
  const { mode } = useTheme();
  const email = profile?.email || user?.email;
  const name =
    learner?.display_name ||
    profile?.full_name ||
    email?.split('@')[0] ||
    'Pembelajar';
  const role = accountRole && ROLE_META[accountRole];
  const [counts] = useState(() => ({
    templates: loadTemplates().length,
    tags: loadTags().length,
  }));
  const [whatsapp, setWhatsapp] = useState<
    'loading' | 'error' | 'connected' | 'unlinked'
  >('loading');

  useEffect(() => {
    if (learnerLoading) return;
    const controller = new AbortController();
    void loadStatus(controller.signal).then(({ state, phone }) => {
      if (!controller.signal.aborted) {
        setWhatsapp(
          state === 'error' ? 'error' : phone ? 'connected' : 'unlinked'
        );
      }
    });
    return () => controller.abort();
  }, [learnerLoading, user?.id]);

  const status: Partial<Record<SettingsSection, string>> = {
    appearance: mode === 'light' ? 'Terang' : 'Gelap',
    whatsapp: {
      loading: 'Memeriksa…',
      error: 'Gagal diperiksa',
      connected: 'Terhubung',
      unlinked: 'Belum terhubung',
    }[whatsapp],
    templates: `${counts.templates} templat`,
    fields: `${counts.tags} tag`,
  };

  return (
    <>
      <section
        aria-label="Profil"
        className="relative isolate flex min-h-[170px] items-center gap-4 overflow-hidden rounded-[18px] bg-[#e2f5ee] p-5 text-[#10392f] ring-1 ring-black/5 ring-inset @2xl:min-h-[185px] @2xl:gap-[22px] @2xl:px-[34px] dark:bg-[#163834] dark:text-white"
      >
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[url('/settings-lake.svg')] [mask-image:linear-gradient(to_right,transparent_40%,black)] bg-size-[690px_100%] bg-[74%_bottom] bg-no-repeat opacity-55 @2xl:[mask-image:linear-gradient(to_right,transparent_32%,black_70%)] @2xl:bg-size-[100%_100%] @2xl:opacity-100 dark:opacity-65"
        />
        <Avatar className="size-16 border-4 border-white/95 shadow-[0_3px_12px_#0646321a] @2xl:size-[86px]">
          {profile?.avatar_url && (
            <AvatarImage src={profile.avatar_url} alt="" />
          )}
          <AvatarFallback className="bg-linear-to-br from-[#10af82] to-[#00664e] text-2xl font-bold text-white @2xl:text-[34px]">
            {name.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1 @2xl:max-w-[40%]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              className="truncate text-xl font-bold tracking-[-0.04em] @2xl:text-2xl"
              title={name}
            >
              {name}
            </h2>
            {role && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#f8d888] bg-[#fff5db] px-2 py-0.5 text-xs font-medium text-[#965e00]">
                <role.icon size={14} />
                {role.label}
              </span>
            )}
          </div>
          {email && (
            <p
              title={email}
              className="mt-0.5 truncate text-sm text-[#496a62] @2xl:text-[15px] dark:text-[#c1ddd6]"
            >
              {email}
            </p>
          )}
          <button
            type="button"
            onClick={() => onSelect('profile')}
            className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-[9px] border border-[#caddd6] bg-white/95 px-3.5 text-sm font-semibold text-[#10392f] shadow-xs transition-colors hover:bg-emerald-50"
          >
            <Pencil size={14} />
            Edit profil
          </button>
        </div>
      </section>
      <div className="mt-7 grid gap-6 @4xl:grid-cols-2">
        {groups.map(({ title, items }) => (
          <section key={title} className="min-w-0">
            <h2 className="mb-4 text-xl font-bold tracking-[-0.035em]">
              {title}
            </h2>
            <div className="@container/list divide-y divide-[#dfe8e5] rounded-2xl border border-[#dfe8e5] bg-white px-4 shadow-xs @3xl:px-6 dark:divide-white/10 dark:border-white/10 dark:bg-[#162325]">
              {items.map((id) => {
                const { label, icon: Icon, description } = SECTION_META[id];
                const warning =
                  id === 'whatsapp' &&
                  (whatsapp === 'unlinked' || whatsapp === 'error');
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelect(id)}
                    className="settings-row group flex min-h-24 w-full items-center gap-3 py-4 text-left tracking-[-0.02em] @sm/list:gap-[15px]"
                  >
                    <span
                      className={`grid size-10 shrink-0 place-items-center rounded-[13px] @sm/list:size-11 ${colors[id]}`}
                    >
                      <Icon className="size-[21px]" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                      <span>
                        <span className="block font-semibold transition-colors group-hover:text-[#00785b] dark:group-hover:text-emerald-300">
                          {label === 'WhatsApp'
                            ? label
                            : label[0] + label.slice(1).toLowerCase()}
                        </span>
                        <span className="mt-1 block text-sm text-[#60716e] dark:text-[#afc4bf]">
                          {description}
                        </span>
                      </span>
                      {status[id] && (
                        <span
                          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${
                            warning
                              ? 'bg-[#fff4de] text-[#9c5600] dark:bg-amber-900/40 dark:text-amber-200'
                              : 'bg-[#f2f6f5] text-[#455855] dark:bg-white/10 dark:text-[#cfdfdb]'
                          }`}
                        >
                          {(id === 'appearance' ||
                            (id === 'whatsapp' &&
                              whatsapp === 'connected')) && (
                            <span className="size-2 rounded-full bg-[#009872]" />
                          )}
                          {status[id]}
                        </span>
                      )}
                    </span>
                    <ChevronRight className="size-[18px] shrink-0 text-[#879994] transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
