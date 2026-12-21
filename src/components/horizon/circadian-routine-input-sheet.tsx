"use client";

import { memo, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { X, ChevronDown, Trash2, Moon, Plus, Sparkles } from "lucide-react";

export type CircadianTemplate = "Pelajar SMA" | "Mahasiswa" | "Pekerja";

export interface RoutineActivity {
  id: string;
  name: string;
  start: string;
  end: string;
}

export interface CircadianRoutineDraft {
  template: CircadianTemplate;
  activities: Omit<RoutineActivity, "id">[];
  microDurationMinutes: number;
  prepMinutes: number;
  sleepTarget: string;
}

interface CircadianRoutineInputSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onAnalyze: (draft: CircadianRoutineDraft) => void;
  analyzing?: boolean;
  initialDraft?: CircadianRoutineDraft | null;
}

const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) =>
  [String(Math.floor(i / 2)).padStart(2, "0"), i % 2 ? "30" : "00"].join(":")
);
// Slot target jam tidur malam: 20:00 – 01:00
const SLEEP_OPTIONS = [...TIME_OPTIONS.slice(40), ...TIME_OPTIONS.slice(0, 3)];

const TEMPLATE_PRESETS: Record<
  CircadianTemplate,
  { activities: Omit<RoutineActivity, "id">[]; sleepTarget: string }
> = {
  "Pelajar SMA": {
    activities: [
      { name: "Sekolah", start: "07:00", end: "15:00" },
      { name: "Les / Ekstrakurikuler", start: "15:30", end: "17:00" },
    ],
    sleepTarget: "22:00",
  },
  Mahasiswa: {
    activities: [
      { name: "Perkuliahan", start: "08:00", end: "14:00" },
      { name: "Belajar Mandiri", start: "19:00", end: "21:00" },
    ],
    sleepTarget: "23:00",
  },
  Pekerja: {
    activities: [
      { name: "Bekerja", start: "09:00", end: "17:00" },
      { name: "Commute", start: "17:00", end: "18:00" },
    ],
    sleepTarget: "22:30",
  },
};

const MICRO_DURATIONS = [
  { minutes: 15, hint: "Recommended" },
  { minutes: 20, hint: undefined },
];

const PREP_OPTIONS = [
  { minutes: 0, hint: undefined },
  { minutes: 10, hint: undefined },
  { minutes: 20, hint: "Recommended" },
  { minutes: 30, hint: undefined },
  { minutes: 45, hint: undefined },
];

const newId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const CircadianRoutineInputSheet = memo(function CircadianRoutineInputSheet({
  isOpen,
  onClose,
  onAnalyze,
  analyzing = false,
  initialDraft = null,
}: CircadianRoutineInputSheetProps) {
  const [template, setTemplate] = useState<CircadianTemplate>(
    () => initialDraft?.template ?? "Pelajar SMA"
  );
  const [rows, setRows] = useState<RoutineActivity[]>(() =>
    initialDraft && initialDraft.activities.length > 0
      ? initialDraft.activities.map((a) => ({ ...a, id: newId() }))
      : TEMPLATE_PRESETS[initialDraft?.template ?? "Pelajar SMA"].activities.map((a) => ({ ...a, id: newId() }))
  );
  const [microDuration, setMicroDuration] = useState<number>(
    initialDraft?.microDurationMinutes ?? 15
  );
  const [prepMinutes, setPrepMinutes] = useState<number>(
    initialDraft?.prepMinutes ?? 20
  );
  const [sleepTarget, setSleepTarget] = useState<string>(
    initialDraft?.sleepTarget ?? TEMPLATE_PRESETS[initialDraft?.template ?? "Pelajar SMA"].sleepTarget
  );
  const titleId = useId();

  const handleSelectTemplate = (next: CircadianTemplate) => {
    if (next === template) return;
    setTemplate(next);
    const preset = TEMPLATE_PRESETS[next];
    setRows(preset.activities.map((a) => ({ ...a, id: newId() })));
    setSleepTarget(preset.sleepTarget);
  };

  // Body scroll lock
  useEffect(() => {
    if (!isOpen) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = orig;
    };
  }, [isOpen]);

  // Keyboard shortcut: ESC to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const addRow = () =>
    setRows((r) => [...r, { id: newId(), name: "", start: "08:00", end: "09:00" }]);
  const removeRow = (id: string) =>
    setRows((r) => (r.length > 1 ? r.filter((row) => row.id !== id) : r));
  const updateRow = (id: string, patch: Partial<RoutineActivity>) =>
    setRows((r) => r.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const canAnalyze = rows.length > 0 && rows.every((r) => r.name.trim().length > 0);

  const handleAnalyze = () => {
    if (!canAnalyze || analyzing) return;
    onAnalyze({
      template,
      activities: rows.map(({ name, start, end }) => ({ name, start, end })),
      microDurationMinutes: microDuration,
      prepMinutes,
      sleepTarget,
    });
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/60 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-[390px] my-auto rounded-3xl border border-[#e5e2db]/90 bg-[#FCF9F2] p-5 text-[#16282D] shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-200"
      >
        {/* Header: Step indicator + close */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="rounded-full bg-[#ffdbd0] px-2 py-1 font-mono text-[11px] font-semibold tracking-[0.04em] text-[#69250f]">
              01 / 02
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#16282d]">
              Input Rutinitas
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#f0eee6] bg-white text-[#16282d] transition-colors hover:bg-[#f6f3ec]"
          >
            <X className="h-3 w-3" />
          </button>
        </header>

        {/* Title block */}
        <div className="mt-5 flex flex-col gap-1.5">
          <h2
            id={titleId}
            className="text-2xl font-extrabold leading-[1.18] tracking-[-0.02em] text-[#16282d]"
          >
            Atur Ritme Sirkadian &amp;
            <br />
            Kesibukan Harian
          </h2>
          <p className="text-[13px] leading-[1.45] text-[#424849]">
            Mau dateng dari template, lalu sesuaikan kegiatan dan jam istirahatmu.
          </p>
        </div>

        {/* Template pills */}
        <div className="mt-5 flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-[#16282d]">Template Rutinitas</span>
          <div role="radiogroup" aria-label="Template Rutinitas" className="grid grid-cols-3 gap-2">
            {(Object.keys(TEMPLATE_PRESETS) as CircadianTemplate[]).map((name) => {
              const isActive = template === name;
              return (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => handleSelectTemplate(name)}
                  className={`h-9 cursor-pointer rounded-full border text-[12.5px] transition-all ${
                    isActive
                      ? "border-[#496457] bg-[#cbead9] font-semibold text-[#16282d]"
                      : "border-[#f0eee6] bg-white font-medium text-[#16282d] hover:bg-[#f6f3ec]"
                  }`}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Schedule card */}
        <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-[#f0eee6] bg-white p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold text-[#16282d]">Kegiatan harian</span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#73787a]">
              Waktu / WIB
            </span>
          </div>

          <div
            aria-hidden="true"
            className="grid grid-cols-[1fr_78px_78px_28px] gap-2 px-0.5 text-[11px] font-medium text-[#73787a]"
          >
            <span>Nama kegiatan</span>
            <span>Mulai</span>
            <span>Selesai</span>
            <span className="text-center">Hapus</span>
          </div>

          {rows.map((row) => (
            <div
              key={row.id}
              className="grid grid-cols-[1fr_78px_78px_28px] items-center gap-2"
            >
              <input
                type="text"
                value={row.name}
                onChange={(e) => updateRow(row.id, { name: e.target.value })}
                placeholder="Nama kegiatan"
                aria-label={`Nama kegiatan baris ${rows.indexOf(row) + 1}`}
                className="h-[38px] w-full rounded-lg border border-[#f0eee6] bg-[#f6f3ec] px-2.5 text-[12.5px] font-medium text-[#16282D] outline-none transition-colors focus:border-[#496457]"
              />

              {(["start", "end"] as const).map((field) => (
                <div key={field} className="relative flex items-center">
                  <select
                    value={row[field]}
                    onChange={(e) => updateRow(row.id, { [field]: e.target.value })}
                    aria-label={`${field === "start" ? "Jam mulai" : "Jam selesai"} kegiatan ${
                      row.name || "tanpa nama"
                    }`}
                    className="h-[38px] w-full cursor-pointer appearance-none rounded-lg border border-[#f0eee6] bg-[#f6f3ec] pl-2.5 pr-6 text-[12.5px] font-medium tabular-nums text-[#16282D] outline-none transition-colors focus:border-[#496457]"
                  >
                    {TIME_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 h-2.5 w-2.5 text-[#73787a]" />
                </div>
              ))}

              <button
                type="button"
                onClick={() => removeRow(row.id)}
                disabled={rows.length <= 1}
                aria-label={`Hapus kegiatan ${row.name || "tanpa nama"}`}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#793019] transition-colors hover:bg-[#ffdbd0] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={addRow}
            className="inline-flex h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#f0eee6] bg-[#f6f3ec] text-[12.5px] font-semibold text-[#16282d] transition-colors hover:bg-[#ebe8e1]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Kegiatan Custom</span>
          </button>
        </div>

        <div className="mt-4 h-px w-full bg-[#f0eee6]" />

        {/* Micro learning duration */}
        <div className="mt-4 flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-[#16282d]">Durasi Belajar Mikro</span>
          <div role="radiogroup" aria-label="Durasi Belajar Mikro" className="grid grid-cols-2 gap-2.5">
            {MICRO_DURATIONS.map(({ minutes, hint }) => {
              const isSelected = microDuration === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setMicroDuration(minutes)}
                  className={`flex h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-left transition-all ${
                    isSelected
                      ? "border-[#496457] bg-[#cbead9]"
                      : "border-[#f0eee6] bg-white hover:bg-[#f6f3ec]"
                  }`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                      isSelected
                        ? "border-[#496457] bg-[#496457] shadow-[inset_0_0_0_2.5px_#cbead9]"
                        : "border-[#C4C9CF]"
                    }`}
                  />
                  <span className="text-[13px] font-semibold text-[#16282d]">{minutes} Mins</span>
                  {hint && (
                    <span className="ml-0.5 text-[10.5px] font-medium text-[#5D7A6A]">{hint}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Prep & commute buffer */}
        <div className="mt-4 flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-[#16282d]">Waktu Bersiap &amp; Transport</span>
          <span className="text-[11.5px] leading-snug text-[#424849]">
            Zona pengaman sebelum tiap kegiatan — belajar mikro tidak akan
            ditaruh di tengah-tengah waktu berangkatmu.
          </span>
          <div role="radiogroup" aria-label="Waktu Bersiap dan Transport" className="flex flex-wrap gap-2">
            {PREP_OPTIONS.map(({ minutes, hint }) => {
              const isSelected = prepMinutes === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setPrepMinutes(minutes)}
                  className={`flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] transition-all ${
                    isSelected
                      ? "border-[#496457] bg-[#cbead9] font-semibold text-[#16282d]"
                      : "border-[#f0eee6] bg-white font-medium text-[#16282d] hover:bg-[#f6f3ec]"
                  }`}
                >
                  <span>{minutes === 0 ? "Tanpa" : `${minutes} Menit`}</span>
                  {hint && (
                    <span className="text-[10px] font-medium text-[#5D7A6A]">{hint}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sleep target */}
        <div className="mt-4 flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-[#16282d]">Target Jam Tidur Malam</span>
          <div className="relative flex items-center">
            <Moon className="pointer-events-none absolute left-3.5 h-[15px] w-[15px] text-[#16282D]" />
            <select
              value={sleepTarget}
              onChange={(e) => setSleepTarget(e.target.value)}
              aria-label="Target jam tidur malam"
              className="h-11 w-full cursor-pointer appearance-none rounded-xl border border-[#f0eee6] bg-white pl-10 pr-16 text-[14px] font-bold tabular-nums text-[#16282D] outline-none transition-colors focus:border-[#496457]"
            >
              {SLEEP_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-9 text-[10px] font-semibold tracking-[0.04em] text-[#73787a]">
              WIB
            </span>
            <ChevronDown className="pointer-events-none absolute right-3 h-2.5 w-2.5 text-[#73787a]" />
          </div>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={handleAnalyze}
          disabled={!canAnalyze || analyzing}
          className="mt-5 inline-flex h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#16282d] text-[13.5px] font-semibold text-white transition-all hover:opacity-90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          <span>{analyzing ? "Menganalisis Kesibukan..." : "Analisis Kesibukan dengan AI"}</span>
        </button>
      </section>
    </div>,
    document.body
  );
});
