export const VERIFIER_VERSION = 'nglakoni-v1';
export const MAX_PROOF_BYTES = 10 * 1024 * 1024;
export const PROOF_BUCKET = 'nglakoni-proofs';
export const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type Step = 1 | 2 | 3 | 4;
export interface ModuleAttempt {
  id: string; module_id: string; content_hash: string; status: string;
  question: string | null; answer: string | null; feedback: string | null;
  result: Record<string, unknown> | null;
  dialogue_version?: number; deep_evaluated_version?: number;
  deep_evaluation_status?: string; deep_result?: Record<string, unknown> | null;
}
export interface ProofAttempt {
  id: string; mission_id: string; version: number; status: string;
  storage_path: string | null; verifier_version: string | null;
  socratic_question: string | null; socratic_answer: string | null;
  rejection_reason: string | null; created_at: string; previewUrl?: string;
}
export interface BoardContext {
  topic: { id: string; title: string; description: string | null; ai_modules: import('@/lib/horizon/types').LearningPathModule[] | null } | null;
  mission: { id: string; title: string; status: string } | null;
  deal: { id: string; stage_id: string; pipeline_id: string; mission_id: string } | null;
  modulePassed: boolean;
  moduleAttempt: ModuleAttempt | null;
  reflection: { id: string; reflection_notes: string } | null;
  proof: ProofAttempt | null;
  completedSteps: Step[]; currentStep: Step; canUpload: boolean; progressPercent: number;
}

/** Independent evidence is never inferred from a later step or another deal. */
export function deriveProgress(evidence: {
  modulePassed: boolean; hasReflection: boolean; proof: ProofAttempt | null;
  missionId: string | null;
}) {
  const proof = evidence.proof?.mission_id === evidence.missionId ? evidence.proof : null;
  const completedSteps: Step[] = [];
  if (evidence.modulePassed) completedSteps.push(1);
  if (evidence.hasReflection) completedSteps.push(2);
  if (proof?.storage_path) completedSteps.push(3);
  if (proof?.storage_path && proof.status === 'verified' && proof.verifier_version === VERIFIER_VERSION) completedSteps.push(4);
  return {
    completedSteps,
    currentStep: ([1, 2, 3, 4] as Step[]).find(step => !completedSteps.includes(step)) ?? 4,
    canUpload: evidence.modulePassed && evidence.hasReflection && !completedSteps.includes(4),
    progressPercent: completedSteps.length * 25,
  };
}

export function validateProofFile(size: number, type: string) {
  if (!Number.isInteger(size) || size <= 0 || size > MAX_PROOF_BYTES) throw new Error('Ukuran bukti harus 1 byte–10 MiB.');
  if (!(PROOF_TYPES as readonly string[]).includes(type)) throw new Error('Gunakan JPEG, PNG, atau WebP.');
}

/** Validate actual magic bytes as well as the metadata supplied by the browser. */
export function imageType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([137,80,78,71,13,10,26,10].every((v, i) => bytes[i] === v)) return 'image/png';
  if (String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP') return 'image/webp';
  return null;
}

export function sanitizeModules(modules: import('@/lib/horizon/types').LearningPathModule[]) {
  return modules.map(m => ({ ...m, status: m.moduleNumber === '01' ? 'active' as const : 'locked' as const,
    statusLabel: m.moduleNumber === '01' ? 'Siap Dimulai' : 'Terkunci',
    checklist: m.checklist?.map(item => ({ ...item, isCompleted: false })),
    gaugePercent: 0,
  }));
}
