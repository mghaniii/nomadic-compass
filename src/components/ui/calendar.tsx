'use client';

import { useMemo, useRef, useState } from 'react';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

export interface CalendarProps {
  selected?: Date;
  onSelect?: (date: Date) => void;
  minDate?: Date;
  className?: string;
}

export function Calendar({ selected, onSelect, minDate, className }: CalendarProps) {
  const [viewMonth, setViewMonth] = useState(() =>
    startOfMonth(selected ?? new Date()),
  );
  const gridRef = useRef<HTMLDivElement>(null);

  const days = useMemo(() => {
    const firstDay = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 1 });
    const lastDay = endOfWeek(endOfMonth(viewMonth), { weekStartsOn: 1 });
    return eachDayOfInterval({ start: firstDay, end: lastDay });
  }, [viewMonth]);

  const minDay = minDate ? startOfDay(minDate) : undefined;

  function focusDay(day: Date) {
    const key = format(day, 'yyyy-MM-dd');
    window.requestAnimationFrame(() => {
      const button = gridRef.current?.querySelector<HTMLButtonElement>(
        `[data-day="${key}"]`,
      );
      button?.focus();
    });
  }

  function handleDayKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, day: Date) {
    let nextDay: Date | null = null;
    switch (event.key) {
      case 'ArrowLeft':
        nextDay = addDays(day, -1);
        break;
      case 'ArrowRight':
        nextDay = addDays(day, 1);
        break;
      case 'ArrowUp':
        nextDay = addDays(day, -7);
        break;
      case 'ArrowDown':
        nextDay = addDays(day, 7);
        break;
      case 'Home':
        nextDay = startOfWeek(day, { weekStartsOn: 1 });
        break;
      case 'End':
        nextDay = endOfWeek(day, { weekStartsOn: 1 });
        break;
      case 'PageUp':
        nextDay = addMonths(day, -1);
        break;
      case 'PageDown':
        nextDay = addMonths(day, 1);
        break;
      default:
        return;
    }
    event.preventDefault();
    if (minDay && isBefore(nextDay, minDay)) return;
    if (!isSameMonth(nextDay, viewMonth)) setViewMonth(startOfMonth(nextDay));
    focusDay(nextDay);
  }

  return (
    <div
      className={cn(
        'w-[276px] select-none rounded-xl border border-[#ebe8e1] bg-white p-3 text-[#16282d] shadow-sm dark:border-white/10 dark:bg-[#101c1e] dark:text-[#e5ede9]',
        className,
      )}
      role="dialog"
      aria-label="Pilih tanggal"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setViewMonth((current) => subMonths(current, 1))}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-[#496457] transition-colors hover:border-[#ebe8e1] hover:bg-[#f6f3ec] dark:text-[#95d5b2] dark:hover:border-white/10 dark:hover:bg-[#152327]"
          aria-label="Bulan sebelumnya"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-xs font-bold capitalize" aria-live="polite">
          {format(viewMonth, 'MMMM yyyy', { locale: localeId })}
        </div>
        <button
          type="button"
          onClick={() => setViewMonth((current) => addMonths(current, 1))}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-[#496457] transition-colors hover:border-[#ebe8e1] hover:bg-[#f6f3ec] dark:text-[#95d5b2] dark:hover:border-white/10 dark:hover:bg-[#152327]"
          aria-label="Bulan berikutnya"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAY_LABELS.map((label) => (
          <span
            key={label}
            className="py-1 text-[10px] font-semibold uppercase tracking-wide text-[#73787a] dark:text-[#8ea5a0]"
          >
            {label}
          </span>
        ))}
      </div>

      <div ref={gridRef} className="grid grid-cols-7 gap-0.5" role="grid">
        {days.map((day) => {
          const dayKey = format(day, 'yyyy-MM-dd');
          const isSelected = selected ? isSameDay(day, selected) : false;
          const isToday = isSameDay(day, new Date());
          const isOutsideMonth = !isSameMonth(day, viewMonth);
          const isDisabled = minDay ? isBefore(day, minDay) : false;

          return (
            <button
              key={dayKey}
              type="button"
              data-day={dayKey}
              disabled={isDisabled}
              aria-pressed={isSelected}
              aria-label={format(day, 'EEEE, d MMMM yyyy', { locale: localeId })}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => onSelect?.(day)}
              onKeyDown={(event) => handleDayKeyDown(event, day)}
              className={cn(
                'inline-flex h-8 w-full items-center justify-center rounded-lg text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#2d6a4f]/40 disabled:pointer-events-none disabled:opacity-35',
                isSelected
                  ? 'bg-[#2d6a4f] text-white shadow-xs dark:bg-[#52b788] dark:text-[#0b1f1a]'
                  : 'hover:bg-[#edf5f0] dark:hover:bg-[#183431]',
                !isSelected && isToday && 'border border-[#2d6a4f]/40 font-bold dark:border-[#95d5b2]/50',
                !isSelected && isOutsideMonth && 'text-[#8a9294] dark:text-[#667b76]',
              )}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );
}
