'use client';

import { useState } from 'react';
import { Clock, X } from 'lucide-react';
import { parseTimeInput } from '@/lib/date-format';
import { cn } from '@/lib/utils';

const QUICK_TIMES = [
  { label: 'Pagi 08:00', value: '08:00' },
  { label: 'Siang 13:00', value: '13:00' },
  { label: 'Sore 16:00', value: '16:00' },
  { label: 'Malam 20:00', value: '20:00' },
] as const;

function clampHour(raw: string, fallback: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 2);
  if (!digits) return fallback;
  return String(Math.min(23, Number(digits))).padStart(2, '0');
}

function clampMinute(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 2);
  if (!digits) return '00';
  return String(Math.min(59, Number(digits))).padStart(2, '0');
}

export interface TimePickerProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
}

export function TimePicker({
  value,
  onChange,
  disabled = false,
  className,
  id,
}: TimePickerProps) {
  const initial = parseTimeInput(value);
  const [hourDraft, setHourDraft] = useState(initial?.hour ?? '');
  const [minuteDraft, setMinuteDraft] = useState(initial?.minute ?? '');

  function emit(nextHourDraft: string, nextMinuteDraft: string) {
    if (!nextHourDraft && !nextMinuteDraft) {
      onChange('');
      return;
    }
    const hour = clampHour(nextHourDraft, '08');
    const minute = clampMinute(nextMinuteDraft);
    onChange(`${hour}:${minute}`);
  }

  function handleHourChange(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    setHourDraft(digits);
    emit(digits, minuteDraft);
  }

  function handleMinuteChange(raw: string) {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    setMinuteDraft(digits);
    emit(hourDraft, digits);
  }

  function handleBlur() {
    if (!hourDraft && !minuteDraft) return;
    const hour = clampHour(hourDraft, '08');
    const minute = clampMinute(minuteDraft);
    setHourDraft(hour);
    setMinuteDraft(minute);
    onChange(`${hour}:${minute}`);
  }

  function handleQuickPick(nextValue: string) {
    const parsed = parseTimeInput(nextValue);
    if (!parsed) return;
    setHourDraft(parsed.hour);
    setMinuteDraft(parsed.minute);
    onChange(nextValue);
  }

  function handleClear() {
    setHourDraft('');
    setMinuteDraft('');
    onChange('');
  }

  return (
    <div className={cn('space-y-1.5', className)}>
      <div
        className={cn(
          'flex h-9 items-center gap-1 rounded-xl border border-[#ebe8e1] bg-white px-2.5 text-xs text-[#16282d] transition-colors focus-within:border-[#2d6a4f] focus-within:ring-2 focus-within:ring-[#2d6a4f]/20 dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9] dark:focus-within:border-[#52b788]',
          disabled && 'pointer-events-none opacity-50',
        )}
      >
        <Clock className="h-3.5 w-3.5 shrink-0 text-[#2d6a4f] dark:text-[#95d5b2]" />
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={2}
          placeholder="JJ"
          aria-label="Jam"
          value={hourDraft}
          disabled={disabled}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => handleHourChange(event.target.value)}
          onBlur={handleBlur}
          className="h-full min-w-0 flex-1 bg-transparent text-center font-mono text-xs font-semibold outline-none placeholder:text-[#a6afb0] dark:placeholder:text-[#667b76]"
        />
        <span className="font-mono text-xs font-bold text-[#73787a] dark:text-[#8ea5a0]">:</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={2}
          placeholder="MM"
          aria-label="Menit"
          value={minuteDraft}
          disabled={disabled}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => handleMinuteChange(event.target.value)}
          onBlur={handleBlur}
          className="h-full min-w-0 flex-1 bg-transparent text-center font-mono text-xs font-semibold outline-none placeholder:text-[#a6afb0] dark:placeholder:text-[#667b76]"
        />
        {hourDraft || minuteDraft ? (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Hapus jam"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#73787a] transition-colors hover:bg-[#f6f3ec] hover:text-[#16282d] dark:text-[#8ea5a0] dark:hover:bg-[#1f353b] dark:hover:text-[#e5ede9]"
          >
            <X className="h-3 w-3" />
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1">
        {QUICK_TIMES.map((quick) => (
          <button
            key={quick.value}
            type="button"
            disabled={disabled}
            onClick={() => handleQuickPick(quick.value)}
            className={cn(
              'rounded-lg border px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50',
              value === quick.value
                ? 'border-[#2d6a4f] bg-[#2d6a4f]/10 text-[#2d6a4f] dark:border-[#52b788] dark:bg-[#2d6a4f]/20 dark:text-[#95d5b2]'
                : 'border-[#ebe8e1] bg-white text-[#526260] hover:border-[#2d6a4f]/40 hover:text-[#16282d] dark:border-white/10 dark:bg-[#101c1e] dark:text-[#8ea5a0] dark:hover:text-[#e5ede9]',
            )}
          >
            {quick.label}
          </button>
        ))}
      </div>
    </div>
  );
}
