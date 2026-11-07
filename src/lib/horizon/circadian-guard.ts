/**
 * Circadian Rhythm & Ethical AI Scheduler Guard.
 * Enforces biological rest cycles and cognitive friction awareness (Nomadic Compass Phase 1).
 */

import type { EmotionalFrictionState } from './types';

export interface LearnerCircadianProfile {
  timezone?: string | null;
  activeStartTime?: string | null; // e.g. "07:00:00"
  dndStartTime?: string | null; // e.g. "22:00:00"
  schedulerMode?: 'strict_sirkadian' | 'hybrid' | 'adhoc' | string | null;
}

export interface CircadianEvaluation {
  canDispatchSocratic: boolean;
  status: 'active' | 'quiet_hours' | 'fatigued_hold';
  reason: string;
  localTimeFormatted: string;
  isQuietHours: boolean;
  isFatigued: boolean;
  dndWindow: {
    start: string;
    end: string;
  };
}

/**
 * Parses "HH:MM" or "HH:MM:SS" into minutes from midnight (0..1439).
 */
export function timeStringToMinutes(
  timeStr?: string | null,
  defaultMinutes: number = 0
): number {
  if (!timeStr || typeof timeStr !== 'string') return defaultMinutes;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return defaultMinutes;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return defaultMinutes;
  return ((h % 24) * 60 + (m % 60) + 1440) % 1440;
}

/**
 * Checks whether a given minute of the day falls within a night/quiet window (start -> end).
 * Handles overnight wraps (e.g. 22:00 to 07:00 -> 1320 to 420).
 */
export function isMinuteInQuietWindow(
  currentMin: number,
  startMin: number,
  endMin: number
): boolean {
  if (startMin === endMin) return false;
  if (startMin < endMin) {
    // Daytime window: e.g. 13:00 to 14:00
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight window: e.g. 22:00 to 07:00
  return currentMin >= startMin || currentMin < endMin;
}

/**
 * Evaluates whether proactive Socratic questions should be dispatched or held.
 * Fail-safe: Defaults to timezone 'Asia/Jakarta' and DND 22:00-07:00 if unspecified.
 */
export function evaluateCircadianSchedule(
  profile?: LearnerCircadianProfile | null,
  frictionState?: EmotionalFrictionState | null,
  referenceDate: Date = new Date()
): CircadianEvaluation {
  const timezone = profile?.timezone?.trim() || 'Asia/Jakarta';
  const dndStartStr = profile?.dndStartTime || '22:00:00';
  const activeStartStr = profile?.activeStartTime || '07:00:00';
  const schedulerMode = profile?.schedulerMode || 'hybrid';

  // 1. Resolve Current Local Time in Learner's Timezone
  let localHour = 0;
  let localMinute = 0;
  let localTimeFormatted = '00:00';

  try {
    const formatter = new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(referenceDate);
    const hPart = parts.find((p) => p.type === 'hour')?.value;
    const mPart = parts.find((p) => p.type === 'minute')?.value;
    localHour = hPart ? parseInt(hPart, 10) : referenceDate.getHours();
    localMinute = mPart ? parseInt(mPart, 10) : referenceDate.getMinutes();
    localTimeFormatted = `${String(localHour).padStart(2, '0')}:${String(localMinute).padStart(2, '0')}`;
  } catch {
    // Fallback if timezone string is invalid in runtime
    localHour = referenceDate.getHours();
    localMinute = referenceDate.getMinutes();
    localTimeFormatted = `${String(localHour).padStart(2, '0')}:${String(localMinute).padStart(2, '0')}`;
  }

  const currentMin = localHour * 60 + localMinute;
  const dndStartMin = timeStringToMinutes(dndStartStr, 22 * 60);
  const activeStartMin = timeStringToMinutes(activeStartStr, 7 * 60);

  // 2. Check Quiet Hours
  const isQuietHours =
    schedulerMode !== 'adhoc' &&
    isMinuteInQuietWindow(currentMin, dndStartMin, activeStartMin);

  // 3. Check Emotional Friction / Cognitive Fatigue
  const isFatigued =
    frictionState === 'Lelah' || frictionState === 'Overwhelmed';

  // 4. Determine Ethical AI Scheduler Action
  if (isQuietHours) {
    const cleanStart = dndStartStr.slice(0, 5);
    const cleanEnd = activeStartStr.slice(0, 5);
    return {
      canDispatchSocratic: false,
      status: 'quiet_hours',
      reason: `Hermes menahan pengiriman pesan karena Anda berada dalam Jam Tenang Sirkadian (${cleanStart} - ${cleanEnd} WIB). Beristirahatlah, nalar Anda akan lebih tajam esok pagi.`,
      localTimeFormatted,
      isQuietHours: true,
      isFatigued,
      dndWindow: {
        start: cleanStart,
        end: cleanEnd,
      },
    };
  }

  if (isFatigued) {
    return {
      canDispatchSocratic: false,
      status: 'fatigued_hold',
      reason: `Hermes mendeteksi kondisi batin ${frictionState}. Kuis nalar ditahan sejenak untuk memulihkan energi mental Anda dengan jeda sadar.`,
      localTimeFormatted,
      isQuietHours: false,
      isFatigued: true,
      dndWindow: {
        start: dndStartStr.slice(0, 5),
        end: activeStartStr.slice(0, 5),
      },
    };
  }

  return {
    canDispatchSocratic: true,
    status: 'active',
    reason: 'Jam aktif belajar berkesadaran. Siaga bernalar Sokratis.',
    localTimeFormatted,
    isQuietHours: false,
    isFatigued: false,
    dndWindow: {
      start: dndStartStr.slice(0, 5),
      end: activeStartStr.slice(0, 5),
    },
  };
}

/**
 * Helper to generate a consistent soft-mode reply message during quiet hours.
 * Supports WhatsApp-flavored markdown and web-friendly text.
 */
export function getQuietHoursSoftReply(
  channel: 'whatsapp' | 'web' = 'whatsapp'
): string {
  if (channel === 'whatsapp') {
    return (
      `🌙 *HERMES — Pamong Nomadic Compass*\n\n` +
      `Sudah larut malam, Pembelajar. Pesanmu saya catat, tapi mari kita lanjutkan ` +
      `dialog ini besok pagi setelah tubuhmu beristirahat — nalar yang segar lebih ` +
      `berharga daripada jawaban yang dipaksakan.\n\n` +
      `_Sekarang waktunya beristirahat. Tidur nyenyak._`
    );
  }

  return (
    `🌙 Sudah larut malam, Pembelajar. Pesanmu saya catat, tapi mari kita lanjutkan ` +
    `dialog ini besok pagi setelah tubuhmu beristirahat — nalar yang segar lebih ` +
    `berharga daripada jawaban yang dipaksakan. Sekarang waktunya beristirahat. Tidur nyenyak.`
  );
}
