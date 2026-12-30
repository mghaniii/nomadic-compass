import { z } from 'zod';

export const SUPPORTED_TIMEZONES = [
  'Asia/Jakarta',
  'Asia/Singapore',
  'Australia/Sydney',
  'Europe/London',
  'America/New_York',
] as const;

export const SCHEDULER_MODES = ['fixed', 'adaptive', 'hybrid'] as const;

const timeFormatRegex = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

/**
 * Normalizes a time string to HH:mm for UI inputs.
 * e.g., '07:00:00' -> '07:00', '7:00' -> '07:00'
 */
export function normalizeTimeToHHmm(timeStr?: string | null): string {
  if (!timeStr) return '07:00';
  const match = timeStr.trim().match(timeFormatRegex);
  if (!match) return '07:00';
  return `${match[1]}:${match[2]}`;
}

/**
 * Normalizes a time string to HH:mm:ss for Postgres TIME storage.
 */
export function normalizeTimeToDb(
  timeStr?: string | null,
  fallback = '07:00:00'
): string {
  if (!timeStr) return fallback;
  const match = timeStr.trim().match(timeFormatRegex);
  if (!match) return fallback;
  const ss = match[3] ?? '00';
  return `${match[1]}:${match[2]}:${ss}`;
}

export const updatePersonaSchema = z.object({
  personaMode: z.enum(['sokratis', 'santai', 'sarkas']),
}).strict();

export const updateLearnerProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name tidak boleh kosong')
    .max(100, 'Display name maksimal 100 karakter'),
  timezone: z.enum(SUPPORTED_TIMEZONES, {
    errorMap: () => ({ message: 'Timezone tidak didukung' }),
  }),
  schedulerMode: z.enum(SCHEDULER_MODES, {
    errorMap: () => ({ message: 'Mode scheduler tidak valid' }),
  }),
  activeStartTime: z
    .string()
    .regex(timeFormatRegex, 'Format jam aktif mulai harus HH:mm'),
  activeEndTime: z
    .string()
    .regex(timeFormatRegex, 'Format jam aktif selesai harus HH:mm'),
  dndStartTime: z
    .string()
    .regex(timeFormatRegex, 'Format jam DND mulai harus HH:mm'),
  dndEndTime: z
    .string()
    .regex(timeFormatRegex, 'Format jam DND selesai harus HH:mm'),
});

export type UpdateLearnerProfileInput = z.infer<
  typeof updateLearnerProfileSchema
>;

export interface LearnerProfileResponse {
  id: string;
  display_name: string;
  timezone: string;
  locale: string;
  persona_mode: 'sokratis' | 'santai' | 'sarkas';
  scheduler_mode: 'fixed' | 'adaptive' | 'hybrid';
  active_start_time: string;
  active_end_time: string;
  dnd_start_time: string;
  dnd_end_time: string;
  created_at?: string;
  updated_at?: string;
}
