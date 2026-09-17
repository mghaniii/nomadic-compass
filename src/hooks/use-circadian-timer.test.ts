import { describe, it, expect } from 'vitest';
import {
  formatSecondsToScreenTime,
  evaluateFocusLevel,
  getTodayStorageKey,
} from './use-circadian-timer';

describe('useCircadianTimer hook helpers', () => {
  it('formats seconds to human readable Indonesian screen time (Xj Ym)', () => {
    expect(formatSecondsToScreenTime(0)).toBe('0j 00m');
    expect(formatSecondsToScreenTime(65)).toBe('0j 01m');
    expect(formatSecondsToScreenTime(3600)).toBe('1j 00m');
    expect(formatSecondsToScreenTime(8100)).toBe('2j 15m');
    expect(formatSecondsToScreenTime(14400)).toBe('4j 00m');
  });

  it('evaluates focus levels across biological thresholds correctly', () => {
    // Under 2 hours (< 7200s) -> normal ("Fokus Sehat")
    expect(evaluateFocusLevel(3600)).toEqual({
      focusLevel: 'normal',
      focusBadgeLabel: 'Fokus Sehat',
    });

    // 2 hours exactly (7200s) -> warning ("Perlu Jeda")
    expect(evaluateFocusLevel(7200)).toEqual({
      focusLevel: 'warning',
      focusBadgeLabel: 'Perlu Jeda',
    });

    // 3.5 hours (12600s) -> warning ("Perlu Jeda")
    expect(evaluateFocusLevel(12600)).toEqual({
      focusLevel: 'warning',
      focusBadgeLabel: 'Perlu Jeda',
    });

    // 4 hours (14400s) -> limit ("Batas Tercapai")
    expect(evaluateFocusLevel(14400)).toEqual({
      focusLevel: 'limit',
      focusBadgeLabel: 'Batas Tercapai',
    });

    // 5 hours (18000s) -> limit ("Batas Tercapai")
    expect(evaluateFocusLevel(18000)).toEqual({
      focusLevel: 'limit',
      focusBadgeLabel: 'Batas Tercapai',
    });

    // Empathic Recalibration: Daily is 2h 16m (8160s) but session was recalibrated to 0s after break
    expect(evaluateFocusLevel(0, 8160)).toEqual({
      focusLevel: 'normal',
      focusBadgeLabel: 'Fokus Sehat',
    });

    // Daily limit takes precedence when daily reached 4 hours even if session was just reset
    expect(evaluateFocusLevel(0, 14400)).toEqual({
      focusLevel: 'limit',
      focusBadgeLabel: 'Batas Tercapai',
    });
  });

  it('generates a consistent daily key based on local date', () => {
    const testDate = new Date(2026, 8, 16); // Sep 16, 2026
    const key = getTodayStorageKey(testDate);
    expect(key).toBe('nomadic_screentime_2026-09-16');
  });
});
