import type { EmotionalFrictionState } from './types';

export interface ReflectionFrictionInput {
  reflection_notes?: string | null;
  energy_level?: number | null;
}

/**
 * Resolves the emotional friction state from reflection notes and energy level.
 * Single source of truth used across mission creation, send-mission, and the mission-reminder job handler.
 */
export function resolveFrictionState(
  reflection?: ReflectionFrictionInput | null
): EmotionalFrictionState | null {
  if (!reflection) return null;

  const notes = reflection.reflection_notes || '';
  const energy = reflection.energy_level;

  if (
    notes.includes('[Kondisi: Lelah]') ||
    (typeof energy === 'number' && energy <= 2)
  ) {
    return 'Lelah';
  }
  if (notes.includes('[Kondisi: Overwhelmed]')) {
    return 'Overwhelmed';
  }
  if (notes.includes('[Kondisi: Stuck]')) {
    return 'Stuck';
  }

  return null;
}
