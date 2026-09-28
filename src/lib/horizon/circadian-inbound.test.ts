import { describe, it, expect } from 'vitest';
import {
  evaluateCircadianSchedule,
  getQuietHoursSoftReply,
} from './circadian-guard';

describe('Circadian Soft-Mode Inbound Logic', () => {
  describe('getQuietHoursSoftReply helper', () => {
    it('returns WhatsApp-flavored markdown message', () => {
      const reply = getQuietHoursSoftReply('whatsapp');
      expect(reply).toContain('*HERMES — Pamong Nomadic Compass*');
      expect(reply).toContain('Sudah larut malam, Pembelajar.');
      expect(reply).toContain(
        '_Sekarang waktunya beristirahat. Tidur nyenyak._'
      );
    });

    it('returns web-friendly plain text message', () => {
      const reply = getQuietHoursSoftReply('web');
      expect(reply).not.toContain('*HERMES');
      expect(reply).toContain('Sudah larut malam, Pembelajar.');
      expect(reply).toContain('Sekarang waktunya beristirahat. Tidur nyenyak.');
    });

    it('defaults to whatsapp channel if unspecified', () => {
      const reply = getQuietHoursSoftReply();
      expect(reply).toContain('*HERMES — Pamong Nomadic Compass*');
    });
  });

  describe('Circadian Quiet Hours Detection', () => {
    it('detects quiet hours at 22:30 WIB (default 22:00–07:00)', () => {
      // 2026-09-28 22:30:00 WIB (UTC+7 -> 15:30:00 UTC)
      const targetTime = new Date('2026-09-28T15:30:00Z');
      const evalResult = evaluateCircadianSchedule(
        {
          timezone: 'Asia/Jakarta',
          dndStartTime: '22:00:00',
          activeStartTime: '07:00:00',
          schedulerMode: 'hybrid',
        },
        null,
        targetTime
      );

      expect(evalResult.isQuietHours).toBe(true);
      expect(evalResult.canDispatchSocratic).toBe(false);
      expect(evalResult.status).toBe('quiet_hours');
    });

    it('detects quiet hours at 02:00 WIB past midnight', () => {
      // 2026-09-29 02:00:00 WIB (UTC+7 -> 19:00:00 UTC previous day)
      const targetTime = new Date('2026-09-28T19:00:00Z');
      const evalResult = evaluateCircadianSchedule(
        {
          timezone: 'Asia/Jakarta',
          dndStartTime: '22:00:00',
          activeStartTime: '07:00:00',
          schedulerMode: 'hybrid',
        },
        null,
        targetTime
      );

      expect(evalResult.isQuietHours).toBe(true);
      expect(evalResult.canDispatchSocratic).toBe(false);
    });

    it('does NOT trigger quiet hours during daytime at 10:00 WIB', () => {
      // 2026-09-28 10:00:00 WIB (UTC+7 -> 03:00:00 UTC)
      const targetTime = new Date('2026-09-28T03:00:00Z');
      const evalResult = evaluateCircadianSchedule(
        {
          timezone: 'Asia/Jakarta',
          dndStartTime: '22:00:00',
          activeStartTime: '07:00:00',
          schedulerMode: 'hybrid',
        },
        null,
        targetTime
      );

      expect(evalResult.isQuietHours).toBe(false);
      expect(evalResult.canDispatchSocratic).toBe(true);
      expect(evalResult.status).toBe('active');
    });

    it('bypasses quiet hours when schedulerMode is "adhoc" (night owl escape hatch)', () => {
      // 2026-09-28 23:45:00 WIB
      const targetTime = new Date('2026-09-28T16:45:00Z');
      const evalResult = evaluateCircadianSchedule(
        {
          timezone: 'Asia/Jakarta',
          dndStartTime: '22:00:00',
          activeStartTime: '07:00:00',
          schedulerMode: 'adhoc',
        },
        null,
        targetTime
      );

      expect(evalResult.isQuietHours).toBe(false);
      expect(evalResult.canDispatchSocratic).toBe(true);
      expect(evalResult.status).toBe('active');
    });

    it('falls back to Asia/Jakarta 22:00–07:00 if profile is null', () => {
      // 2026-09-28 23:00:00 WIB
      const nightTime = new Date('2026-09-28T16:00:00Z');
      const evalNight = evaluateCircadianSchedule(null, null, nightTime);
      expect(evalNight.isQuietHours).toBe(true);

      // 2026-09-28 14:00:00 WIB
      const dayTime = new Date('2026-09-28T07:00:00Z');
      const evalDay = evaluateCircadianSchedule(null, null, dayTime);
      expect(evalDay.isQuietHours).toBe(false);
    });
  });

  describe('Inbound Routing Filters & Guards', () => {
    const isMissionReportPattern = (text: string) =>
      /\b(selesai|tuntas|done|sudah selesai|beres|acc|lapor|berhasil|misi selesai)\b/i.test(
        text
      );

    it('correctly identifies mission completion reports so they are NOT blocked by soft-mode', () => {
      expect(isMissionReportPattern('misi selesai')).toBe(true);
      expect(isMissionReportPattern('sudah tuntas pamong')).toBe(true);
      expect(isMissionReportPattern('done')).toBe(true);
      expect(isMissionReportPattern('beres')).toBe(true);
      expect(isMissionReportPattern('lapor tugas selesai')).toBe(true);
    });

    it('does NOT mistake Socratic dialogue for mission completion reports', () => {
      expect(isMissionReportPattern('#sokratis apa itu dialektika?')).toBe(
        false
      );
      expect(isMissionReportPattern('Saya merasa nalar itu penting')).toBe(
        false
      );
      expect(
        isMissionReportPattern('Menurut pandangan saya tidak begitu')
      ).toBe(false);
      expect(isMissionReportPattern('Bagaimana cara belajar efektif?')).toBe(
        false
      );
    });
  });
});
