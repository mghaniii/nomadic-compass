import { describe, expect, it } from 'vitest';
import {
  deriveEvidenceProgress,
  deriveProgress,
  imageType,
  proofFileType,
  sanitizeModules,
  validateProjectUrl,
  validateProofFile,
  type ProofAttempt,
} from './domain';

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

  it('accepts PDF proof files within the size limit', () => {
    expect(() => validateProofFile(1024, 'application/pdf')).not.toThrow();
    expect(() => validateProofFile(10485760, 'application/pdf')).not.toThrow();
    expect(() => validateProofFile(10485761, 'application/pdf')).toThrow();
    expect(() => validateProofFile(100, 'text/html')).toThrow();
  });

  it('detects PDF and image magic bytes', () => {
    expect(proofFileType(new TextEncoder().encode('%PDF-1.7\n'))).toBe('application/pdf');
    expect(proofFileType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe('image/png');
    expect(proofFileType(new TextEncoder().encode('<html>'))).toBeNull();
  });
});

describe('evidence progress (/pipelines)', () => {
  const linkProof: ProofAttempt = {
    ...proof,
    storage_path: null,
    media_type: 'link',
    media_url: 'https://example.com/project',
    evidence_kind: 'link',
    source_url: 'https://example.com/project',
    verification_mode: 'evidence',
  };

  it('allows uploading without module evaluation or reflection', () => {
    expect(deriveEvidenceProgress({ hasTopic: false, missionId: 'mission-a', proof: null })).toMatchObject({ canUpload: false, currentStep: 1 });
    expect(deriveEvidenceProgress({ hasTopic: true, missionId: null, proof: null })).toMatchObject({ canUpload: false, currentStep: 2 });
    expect(deriveEvidenceProgress({ hasTopic: true, missionId: 'mission-a', proof: null })).toMatchObject({
      canUpload: true,
      currentStep: 3,
      completedSteps: [1, 2],
    });
  });

  it('counts a link proof as uploaded evidence without storage_path', () => {
    expect(deriveEvidenceProgress({ hasTopic: true, missionId: 'mission-a', proof: linkProof })).toMatchObject({
      completedSteps: [1, 2, 3],
      currentStep: 4,
      canUpload: true,
    });
  });

  it('requires verifier provenance for completion and keeps rejected proofs retryable', () => {
    const rejected = { ...linkProof, status: 'rejected' };
    expect(deriveEvidenceProgress({ hasTopic: true, missionId: 'mission-a', proof: rejected }).canUpload).toBe(true);
    const verified = { ...linkProof, status: 'verified', verifier_version: 'nglakoni-v1' };
    expect(deriveEvidenceProgress({ hasTopic: true, missionId: 'mission-a', proof: verified })).toMatchObject({
      completedSteps: [1, 2, 3, 4],
      progressPercent: 100,
      canUpload: false,
    });
    expect(deriveEvidenceProgress({ hasTopic: true, missionId: 'mission-a', proof: { ...verified, verifier_version: null } }).completedSteps).toEqual([1, 2, 3]);
  });
});

describe('project link validation', () => {
  it('accepts public http(s) links and normalizes them', () => {
    expect(validateProjectUrl('https://example.com/proyek?id=1')).toBe('https://example.com/proyek?id=1');
    expect(validateProjectUrl('  http://github.com/user/repo  ')).toBe('http://github.com/user/repo');
  });

  it('rejects unsafe schemes, credentials, and internal addresses', () => {
    const rejected = [
      'javascript:alert(1)',
      'data:text/html,<h1>x</h1>',
      'file:///etc/passwd',
      'ftp://example.com/file',
      'https://user:pass@example.com/project',
      'http://localhost:3000',
      'http://127.0.0.1/admin',
      'http://10.0.0.5/',
      'http://172.16.0.1/',
      'http://192.168.1.10/',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://metadata.google.internal/',
      'not a url',
    ];
    for (const value of rejected) {
      expect(() => validateProjectUrl(value), value).toThrow();
    }
  });
});
