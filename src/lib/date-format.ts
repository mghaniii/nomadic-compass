import { format, isValid, parse, startOfDay } from 'date-fns';
import { id as localeId } from 'date-fns/locale';

const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse nilai input tanggal `YYYY-MM-DD` sebagai tanggal lokal (bukan UTC),
 * agar tidak bergeser hari karena timezone.
 */
export function parseDateInput(value: string): Date | undefined {
  if (!value || !DATE_INPUT_PATTERN.test(value)) return undefined;
  const parsed = parse(value, 'yyyy-MM-dd', new Date());
  if (!isValid(parsed)) return undefined;
  // Tolak tanggal yang "digulirkan" date-fns seperti 2026-02-31.
  if (format(parsed, 'yyyy-MM-dd') !== value) return undefined;
  return startOfDay(parsed);
}

/** Format Date lokal ke nilai input `YYYY-MM-DD`. */
export function toDateInputValue(date: Date | null | undefined): string {
  if (!date || !isValid(date)) return '';
  return format(date, 'yyyy-MM-dd');
}

/** Label ramah pengguna, mis. `Sen, 30 Des 2026`. */
export function formatDateLabel(value: string): string {
  const date = parseDateInput(value);
  if (!date) return '';
  return format(date, 'EEE, d MMM yyyy', { locale: localeId });
}

export function parseTimeInput(value: string): { hour: string; minute: string } | undefined {
  const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return undefined;
  return { hour: match[1], minute: match[2] };
}

export function toTimeInputValue(hour: string, minute: string): string {
  const safeHour = /^([01]\d|2[0-3])$/.test(hour) ? hour : '08';
  const safeMinute = /^[0-5]\d$/.test(minute) ? minute : '00';
  return `${safeHour}:${safeMinute}`;
}
