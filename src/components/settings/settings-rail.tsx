'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, CornerDownLeft, Search, X } from 'lucide-react';
import {
  SECTION_META,
  SETTINGS_SECTIONS,
  searchSections,
  type SettingsSection,
} from './settings-sections';
import { tones } from './settings-ui';

const categories = [
  { title: 'Akun', items: ['profile', 'security', 'appearance'] },
  { title: 'Ruang kerja', items: ['whatsapp', 'templates', 'fields'] },
] as const;
const colors = {
  profile: tones.green,
  security: tones.blue,
  appearance: tones.purple,
  whatsapp: tones.whatsapp,
  templates: tones.amber,
  fields: tones.pink,
};

function SettingsSearch({
  onSelect,
}: {
  onSelect: (id: SettingsSection) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const matches = searchSections(query).filter((id) => id !== 'overview');
  const current = matches[index];
  function show() {
    dialog.current?.showModal();
    input.current?.focus();
  }
  function select(id: SettingsSection) {
    dialog.current?.close();
    onSelect(id);
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.key !== '/' ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.defaultPrevented ||
        document.querySelector('dialog[open],[role="dialog"]')
      )
        return;
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          e.target.closest('input,textarea,select'))
      )
        return;
      e.preventDefault();
      show();
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  useEffect(() => {
    if (dialog.current?.open && current)
      document
        .getElementById('find-' + current)
        ?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-keyshortcuts="/"
        aria-haspopup="dialog"
        aria-label="Cari pengaturan"
        className="flex h-11 shrink-0 items-center gap-2.5 rounded-[10px] border border-[#dce6e3] bg-white px-3 text-sm text-[#5d706d] shadow-xs hover:border-emerald-600 @2xl:w-[246px] dark:border-white/15 dark:bg-[#162325] dark:text-[#c0d0cd]"
      >
        <Search size={18} />
        Cari pengaturan
        <kbd className="ml-auto rounded border bg-[#f6f9f8] px-1.5 font-sans text-xs leading-5 dark:bg-white/5">
          /
        </kbd>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="search-title"
        className="fixed inset-0 m-auto max-h-[92dvh] w-[min(620px,94vw)] flex-col overflow-hidden rounded-[21px] bg-white text-[#162725] shadow-2xl backdrop:bg-[#102624]/40 backdrop:backdrop-blur-[3px] open:flex dark:bg-[#162325] dark:text-slate-100"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
        onClose={() => {
          setQuery('');
          setIndex(0);
        }}
      >
        <div className="shrink-0 px-5 pt-[22px] sm:px-7">
          <div className="mb-4 flex items-center justify-between">
            <h2
              className="text-[21px] font-bold tracking-tight"
              id="search-title"
            >
              Cari pengaturan
            </h2>
            <button
              type="button"
              aria-label="Tutup pencarian"
              onClick={() => dialog.current?.close()}
              className="grid size-8 place-items-center rounded-full bg-[#f4f7f6] text-[#596865] hover:bg-[#e0f4ec] dark:bg-white/10 dark:text-white"
            >
              <X size={18} />
            </button>
          </div>
          <label className="flex h-[51px] items-center gap-3.5 rounded-xl border px-4 focus-within:border-emerald-600 focus-within:ring-4 focus-within:ring-emerald-600/10">
            <Search className="size-5 shrink-0 text-emerald-700 dark:text-emerald-300" />
            <input
              ref={input}
              type="search"
              role="combobox"
              aria-label="Cari pengaturan"
              aria-expanded="true"
              aria-controls="settings-results"
              aria-activedescendant={current ? 'find-' + current : undefined}
              aria-autocomplete="list"
              placeholder="Cari profil, kata sandi, tema, atau tag..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  dialog.current?.close();
                  return;
                }
                if (e.nativeEvent.isComposing || !matches.length) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  select(current);
                }
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  setIndex(
                    (index +
                      (e.key === 'ArrowDown' ? 1 : -1) +
                      matches.length) %
                      matches.length
                  );
                }
              }}
              className="min-w-0 flex-1 text-[15px] caret-emerald-700 outline-none placeholder:text-[#758481]"
            />
          </label>
        </div>
        <div
          id="settings-results"
          role="listbox"
          aria-label="Hasil pencarian"
          className="no-scrollbar min-h-0 overflow-y-auto px-[15px] pt-6 pb-4"
        >
          {!matches.length && (
            <p role="status" className="p-3 text-sm">
              Tidak ditemukan. Coba kata kunci lain.
            </p>
          )}
          {categories.map(({ title, items }) => {
            const visible = items.filter((id) => matches.includes(id));
            return (
              visible.length > 0 && (
                <div
                  role="group"
                  aria-label={title}
                  key={title}
                  className="not-first:mt-5"
                >
                  <h3 className="mb-2 px-[13px] text-xs font-semibold tracking-[.1em] text-[#647571] uppercase dark:text-slate-300">
                    {title}
                  </h3>
                  {visible.map((id) => {
                    const { label, icon: Icon, description } = SECTION_META[id];
                    return (
                      <button
                        type="button"
                        role="option"
                        tabIndex={-1}
                        key={id}
                        id={'find-' + id}
                        aria-selected={current === id}
                        onPointerMove={() => setIndex(matches.indexOf(id))}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => select(id)}
                        className="flex min-h-[60px] w-full items-center gap-3.5 rounded-xl px-[13px] py-2 text-left aria-selected:bg-[#e8f7f1] aria-selected:text-[#006f54] dark:aria-selected:bg-emerald-900/50 dark:aria-selected:text-emerald-200"
                      >
                        <span
                          className={
                            colors[id] +
                            ' grid size-[38px] shrink-0 place-items-center rounded-[10px]'
                          }
                        >
                          <Icon className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold">
                            {id === 'whatsapp'
                              ? label
                              : label[0] + label.slice(1).toLowerCase()}
                          </span>
                          <span className="block text-sm text-[#62736f] dark:text-slate-300">
                            {description}
                          </span>
                        </span>
                        {current === id ? (
                          <CornerDownLeft size={16} />
                        ) : (
                          <ChevronRight size={16} className="opacity-50" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )
            );
          })}
        </div>
      </dialog>
    </>
  );
}

export function SettingsRail({
  active,
  onSelect,
}: {
  active: SettingsSection;
  onSelect: (id: SettingsSection) => void;
}) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [active]);
  return (
    <div className="mb-6 @3xl:mb-[26px] print:hidden">
      <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <div>
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.055em] @2xl:text-[32px]">
            Pengaturan
          </h1>
          <p className="mt-2 text-sm text-[#596d69] @3xl:text-base dark:text-[#afc4bf]">
            Kelola akun, preferensi, dan ruang belajar kamu.
          </p>
        </div>
        <SettingsSearch onSelect={onSelect} />
      </div>
      <nav
        aria-label="Bagian pengaturan"
        className="no-scrollbar mt-4 flex justify-between gap-5 overflow-x-auto border-b border-[#dfe8e5] text-sm @5xl:text-[15px] dark:border-white/15"
      >
        {SETTINGS_SECTIONS.map((id) => {
          const { icon: Icon, label } = SECTION_META[id];
          const selected = id === active;
          return (
            <button
              key={id}
              type="button"
              aria-current={selected ? 'page' : undefined}
              ref={selected ? current : undefined}
              onClick={() => onSelect(id)}
              className={
                'relative flex h-[52px] shrink-0 items-center gap-2 tracking-[-0.02em] transition-colors focus-visible:-outline-offset-2 ' +
                (selected
                  ? 'font-semibold text-[var(--settings-accent)] after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t after:bg-[var(--settings-accent)] dark:text-emerald-300'
                  : 'font-medium text-[#5e706e] hover:text-emerald-700 dark:text-[#afc4bf] dark:hover:text-emerald-300')
              }
            >
              <Icon className="size-[18px]" />
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
