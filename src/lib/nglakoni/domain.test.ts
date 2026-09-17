import { describe, expect, it } from 'vitest';
import { deriveProgress, imageType, sanitizeModules, validateProofFile, type ProofAttempt } from './domain';

const proof: ProofAttempt = { id: 'proof-a', mission_id: 'mission-a', version: 1, status: 'uploaded', storage_path: 'a/b/c', verifier_version: null,
  socratic_question: null, socratic_answer: null, rejection_reason: null, created_at: '2026-09-14' };
describe('persisted Tri-Nga evidence', () => {
  it('does not infer completed prerequisites from a late proof', () => {
    expect(deriveProgress({ modulePassed: false, hasReflection: false, proof, missionId: 'mission-a' })).toEqual({
      currentStep: 1, completedSteps: [3], progressPercent: 25, canUpload: false,
    });
  });
  it('requires both module evaluation and topic reflection for upload', () => {
    expect(deriveProgress({ modulePassed: true, hasReflection: false, proof: null, missionId: null })).toMatchObject({ currentStep: 2, canUpload: false });
    expect(deriveProgress({ modulePassed: true, hasReflection: true, proof: null, missionId: 'mission-a' })).toMatchObject({ currentStep: 3, canUpload: true });
  });
  it('ignores a proof belonging to another mission', () => {
    expect(deriveProgress({ modulePassed: false, hasReflection: false, proof, missionId: 'mission-b' }).completedSteps).toEqual([]);
  });
  it('does not promote a legacy verified record', () => {
    expect(deriveProgress({ modulePassed: true, hasReflection: true, proof: { ...proof, status: 'verified' }, missionId: 'mission-a' }).completedSteps).toEqual([1, 2, 3]);
  });
  it('requires a stored object and verifier provenance for completion', () => {
    const verified = { ...proof, status: 'verified', verifier_version: 'nglakoni-v1' };
    expect(deriveProgress({ modulePassed: true, hasReflection: true, proof: verified, missionId: 'mission-a' })).toMatchObject({ currentStep: 4, progressPercent: 100, canUpload: false });
    expect(deriveProgress({ modulePassed: true, hasReflection: true, proof: { ...verified, storage_path: null }, missionId: 'mission-a' }).completedSteps).toEqual([1, 2]);
  });
  it('enforces file limits and real signatures', () => {
    for (const size of [0, -1, 1.5, 10485761, NaN]) expect(() => validateProofFile(size, 'image/png')).toThrow();
    expect(() => validateProofFile(100, 'image/svg+xml')).toThrow();
    expect(() => validateProofFile(10485760, 'image/png')).not.toThrow();
    expect(imageType(new Uint8Array([137,80,78,71,13,10,26,10]))).toBe('image/png');
    expect(imageType(new Uint8Array([255,216,255]))).toBe('image/jpeg');
    expect(imageType(new TextEncoder().encode('<script>'))).toBeNull();
  });
  it('normalizes browser/AI completion claims', () => {
    expect(sanitizeModules([{ id: 'a', moduleNumber: '01', moduleType: 'course', title: 'Rust', description: 'Ownership', typeLabel: '01', status: 'completed', statusLabel: 'Lulus',
      checklist: [{ id: 'x', text: 'Belajar', isCompleted: true }], gaugePercent: 100,
    }])[0]).toMatchObject({ status: 'active', gaugePercent: 0, checklist: [{ isCompleted: false }] });
  });
});
