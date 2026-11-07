import { describe, it, expect } from 'vitest';
import {
  timeStringToMinutes,
  isMinuteInQuietWindow,
  evaluateCircadianSchedule,
} from './circadian-guard';

describe('Circadian & Ethical AI Scheduler Guard', () => {
  it('parses time strings to day minutes correctly', () => {
    expect(timeStringToMinutes('00:00:00')).toBe(0);
    expect(timeStringToMinutes('07:30:00')).toBe(450);
    expect(timeStringToMinutes('22:00:00')).toBe(1320);
    expect(timeStringToMinutes('23:59:00')).toBe(1439);
    expect(timeStringToMinutes(null, 100)).toBe(100);
  });

  it('correctly identifies overnight quiet window (e.g. 22:00 to 07:00)', () => {
    const start = 22 * 60; // 1320
    const end = 7 * 60; // 420

    // Midnight 23:30 -> in quiet window
    expect(isMinuteInQuietWindow(23 * 60 + 30, start, end)).toBe(true);

    // Early morning 03:15 -> in quiet window
    expect(isMinuteInQuietWindow(3 * 60 + 15, start, end)).toBe(true);

    // Morning 08:00 -> outside quiet window (active)
    expect(isMinuteInQuietWindow(8 * 60, start, end)).toBe(false);

    // Afternoon 14:00 -> outside quiet window (active)
    expect(isMinuteInQuietWindow(14 * 60, start, end)).toBe(false);
  });

  it('holds Socratic dispatch when within quiet hours (e.g. 23:00)', () => {
    // 23:00 WIB (UTC 16:00)
    const testDate = new Date('2026-09-16T16:00:00.000Z');

    const result = evaluateCircadianSchedule(
      {
        timezone: 'Asia/Jakarta',
        dndStartTime: '22:00:00',
        activeStartTime: '07:00:00',
      },
      'Tenang',
      testDate
    );

    expect(result.canDispatchSocratic).toBe(false);
    expect(result.status).toBe('quiet_hours');
    expect(result.isQuietHours).toBe(true);
    expect(result.reason).toContain('Jam Tenang Sirkadian');
  });

  it('holds Socratic dispatch when learner is cognitively fatigued even in active hours', () => {
    // 10:00 WIB (UTC 03:00)
    const testDate = new Date('2026-09-16T03:00:00.000Z');

    const result = evaluateCircadianSchedule(
      {
        timezone: 'Asia/Jakarta',
        dndStartTime: '22:00:00',
        activeStartTime: '07:00:00',
      },
      'Lelah',
      testDate
    );

    expect(result.canDispatchSocratic).toBe(false);
    expect(result.status).toBe('fatigued_hold');
    expect(result.isFatigued).toBe(true);
    expect(result.isQuietHours).toBe(false);
    expect(result.reason).toContain('Kuis nalar ditahan sejenak');
  });

  it('allows Socratic dispatch during active hours with calm mind', () => {
    // 14:30 WIB (UTC 07:30)
    const testDate = new Date('2026-09-16T07:30:00.000Z');

    const result = evaluateCircadianSchedule(
      {
        timezone: 'Asia/Jakarta',
        dndStartTime: '22:00:00',
        activeStartTime: '07:00:00',
      },
      'Tenang',
      testDate
    );

    expect(result.canDispatchSocratic).toBe(true);
    expect(result.status).toBe('active');
    expect(result.isQuietHours).toBe(false);
    expect(result.isFatigued).toBe(false);
  });
});
