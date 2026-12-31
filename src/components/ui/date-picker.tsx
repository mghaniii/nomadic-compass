'use client';

import { useState } from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  formatDateLabel,
  parseDateInput,
  toDateInputValue,
} from '@/lib/date-format';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  minDate?: Date;
  clearable?: boolean;
  className?: string;
  id?: string;
}

export function DatePicker({
  value,
  onChange,
  placeholder = 'Pilih tanggal',
  disabled = false,
  minDate,
  clearable = true,
  className,
  id,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = parseDateInput(value);
  const label = formatDateLabel(value);

  function handleSelect(date: Date) {
    onChange(toDateInputValue(date));
    setOpen(false);
  }

  function handleToday() {
    handleSelect(new Date());
  }

  function handleClear() {
    onChange('');
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        type="button"
        disabled={disabled}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-[#ebe8e1] bg-white px-3 text-left text-xs font-medium text-[#16282d] transition-colors outline-none hover:border-[#2d6a4f]/40 focus-visible:border-[#2d6a4f] focus-visible:ring-2 focus-visible:ring-[#2d6a4f]/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#152327] dark:text-[#e5ede9] dark:focus-visible:border-[#52b788]',
          !label && 'text-[#73787a] dark:text-[#8ea5a0]',
          className,
        )}
        aria-label={label ? `Tanggal dipilih: ${label}` : placeholder}
      >
        <span className="flex min-w-0 items-center gap-2">
          <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-[#2d6a4f] dark:text-[#95d5b2]" />
          <span className="truncate">{label || placeholder}</span>
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="z-[70] w-auto border-0 bg-transparent p-0 shadow-none ring-0"
      >
        <Calendar
          key={value || 'no-date'}
          selected={selected}
          onSelect={handleSelect}
          minDate={minDate}
        />
        <div className="mt-1 flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={handleToday}
            className="rounded-lg px-2 py-1 text-[11px] font-bold text-[#2d6a4f] transition-colors hover:bg-[#edf5f0] dark:text-[#95d5b2] dark:hover:bg-[#183431]"
          >
            Hari ini
          </button>
          {clearable && value ? (
            <button
              type="button"
              onClick={handleClear}
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#73787a] transition-colors hover:bg-[#f6f3ec] hover:text-[#16282d] dark:text-[#8ea5a0] dark:hover:bg-[#152327] dark:hover:text-[#e5ede9]"
            >
              Hapus tanggal
            </button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
