import { describe, it, expect } from 'vitest';
import {
  formatSecondsToScreenTime,
  evaluateFocusLevel,
  getTodayStorageKey,
  useCircadianTimer,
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

describe('useCircadianTimer hydration safety', () => {
  it('exposes the same values on the server as on the first client render', () => {
    // The hydration bug this guards against: the hook used to read localStorage
    // inside its useState initializers, so a user with e.g. 1h of accumulated
    // screen time rendered "0j 00m" on the server but "1j 00m" on the client's
    // first paint -> React hydration mismatch on every dashboard reload.
    //
    // The fix initializes every useState to the SSR-safe default and hydrates
    // from localStorage in an effect. This test asserts the invariant the
    // source must keep: hydrating with populated localStorage must NOT change
    // what the very first render produces.
    //
    // We cannot render the hook here (no @testing-library/react), so we assert
    // on the module surface instead: no state initializer may touch storage.
    const source = require('fs').readFileSync(
      require('path').join(__dirname, 'use-circadian-timer.ts'),
      'utf-8'
    );

    // Extract only the four useState declarations (they end at the hydration
    // effect marker) and confirm each is a plain literal — no arrow function
    // reading localStorage. The effect that follows is allowed to read
    // storage; the initializers must not.
    const sourceUpToRefs = source.slice(
      source.indexOf('const [totalSeconds'),
      source.indexOf('// Hydrate persisted values AFTER mount')
    );
    expect(sourceUpToRefs).not.toContain('localStorage.getItem');
    expect(sourceUpToRefs).not.toContain("typeof window === 'undefined'");
    // All four states initialize deterministically.
    expect(sourceUpToRefs).toMatch(/useState<number>\(initialBaseSeconds\)/);
    expect(sourceUpToRefs).toMatch(/useState<string \| null>\(null\)/);
    expect(sourceUpToRefs).toMatch(/useState<boolean>\(true\)/);
    // ...and the persisted values are still hydrated, just post-mount.
    expect(source).toContain('localStorage.getItem(getTodayStorageKey()');
  });
});
