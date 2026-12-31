export const VERIFIER_VERSION = 'nglakoni-v1';
export const MAX_PROOF_BYTES = 10 * 1024 * 1024;
export const PROOF_BUCKET = 'nglakoni-proofs';
export const PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const MAX_PROJECT_URL_LENGTH = 2048;
export const EVIDENCE_RELEVANCE_THRESHOLD = 0.70;
/**
 * Mode demo: bukti karya di /pipelines langsung diterima tanpa analisis AI.
 * Ubah ke `false` untuk mengaktifkan kembali verifikasi AI + ekstraksi penuh.
 */
export const DEMO_EVIDENCE_ACCEPT = true;
export type Step = 1 | 2 | 3 | 4;
export type EvidenceKind = 'image' | 'pdf' | 'link';
export type VerificationMode = 'socratic' | 'evidence';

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
  media_type?: string | null; media_url?: string | null;
  evidence_kind?: EvidenceKind | null;
  source_url?: string | null;
  verification_mode?: VerificationMode;
}
export interface ProgressState {
  completedSteps: Step[];
  currentStep: Step;
  canUpload: boolean;
  progressPercent: number;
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
  /** Progres khusus alur bukti karya mandiri (/pipelines), tanpa gate Sokratis/refleksi. */
  evidenceProgress: ProgressState;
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

/**
 * Progres untuk alur bukti karya mandiri di /pipelines.
 * Sokratis dan refleksi tidak menjadi prasyarat unggah; pengguna cukup memilih
 * topik, memulai misi, lalu mengunggah karya nyata (berkas atau tautan proyek).
 */
export function deriveEvidenceProgress(evidence: {
  hasTopic: boolean; missionId: string | null; proof: ProofAttempt | null;
}): ProgressState {
  const proof =
    evidence.missionId && evidence.proof?.mission_id === evidence.missionId
      ? evidence.proof
      : null;
  const verified = !!proof && proof.status === 'verified' && proof.verifier_version === VERIFIER_VERSION;
  const hasEvidence = !!proof && !['rejected', 'inconclusive', 'failed'].includes(proof.status);
  const completedSteps: Step[] = [];
  if (evidence.hasTopic) completedSteps.push(1);
  if (evidence.hasTopic && evidence.missionId) completedSteps.push(2);
  if (hasEvidence) completedSteps.push(3);
  if (verified) completedSteps.push(4);
  return {
    completedSteps,
    currentStep: ([1, 2, 3, 4] as Step[]).find(step => !completedSteps.includes(step)) ?? 4,
    canUpload: evidence.hasTopic && !!evidence.missionId && !verified,
    progressPercent: completedSteps.length * 25,
  };
}

export interface KanbanMissionRef {
  id: string;
  topic_id: string | null;
}

export interface KanbanTopicRef {
  id: string;
  status: string | null;
}

/**
 * Kanban hanya boleh menampilkan deal yang masih terhubung ke topik belajar
 * yang hidup (bukan archived). Deal manual (tanpa mission_id) dan misi manual
 * ber-kategori (notes `[Kategori: ...]`) tetap ditampilkan walau tanpa topik.
 * Mission yatim (`topic_id=NULL`) tanpa catatan kategori adalah sisa topik
 * yang sudah dihapus dan harus disembunyikan.
 */
export function filterVisibleKanbanDeals<
  T extends { mission_id?: string | null; notes?: string | null },
>(
  deals: T[],
  missionsById: Map<string, KanbanMissionRef>,
  topicsById: Map<string, KanbanTopicRef>
): T[] {
  return deals.filter((deal) => {
    if (!deal.mission_id) return true;
    const mission = missionsById.get(deal.mission_id);
    if (!mission) return false;
    if (!mission.topic_id) {
      return typeof deal.notes === 'string' && deal.notes.includes('[Kategori:');
    }
    const topic = topicsById.get(mission.topic_id);
    if (!topic) return false;
    return topic.status !== 'archived';
  });
}

/**
 * Hanya misi yang dibuat lewat form manual "Tambah Misi -> Simpan Misi"
 * (`POST /api/horizon/missions`) yang boleh diedit dari kartu Kanban.
 * Misi hasil topik belajar (RPC nglakoni_command) tidak punya metadata
 * `[Kategori: ...]` di notes dan harus read-only dari Kanban.
 */
export function isEditableKanbanDeal<T extends { notes?: string | null }>(deal: T): boolean {
  return typeof deal.notes === 'string' && deal.notes.includes('[Kategori:');
}

export function validateProofFile(size: number, type: string) {
  if (!Number.isInteger(size) || size <= 0 || size > MAX_PROOF_BYTES) throw new Error('Ukuran bukti harus 1 byte–10 MiB.');
  if (!(PROOF_TYPES as readonly string[]).includes(type)) throw new Error('Gunakan JPEG, PNG, WebP, atau PDF.');
}

/** Validate actual magic bytes as well as the metadata supplied by the browser. */
export function imageType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return 'image/png';
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

/** Magic-byte check for every allowed proof type, including text-based PDF. */
export function proofFileType(bytes: Uint8Array): string | null {
  if (bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-') {
    return 'application/pdf';
  }
  return imageType(bytes);
}

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function isBlockedIpv4([a, b, c]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function parseMappedIpv6(tail: string): number[] | null {
  // Dotted form (::ffff:127.0.0.1) or two hextets (::ffff:7f00:1).
  const dotted = parseIpv4(tail);
  if (dotted) return dotted;
  const parts = tail.split(':');
  if (parts.length !== 2) return null;
  const hi = Number.parseInt(parts[0], 16);
  const lo = Number.parseInt(parts[1], 16);
  if (!Number.isInteger(hi) || !Number.isInteger(lo) || hi < 0 || hi > 0xffff || lo < 0 || lo > 0xffff) {
    return null;
  }
  return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
}

/** True when a hostname/IP is local, private, link-local, metadata, or reserved. */
export function isBlockedAddress(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!normalized) return true;
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized === 'metadata.google.internal' ||
    normalized === 'metadata'
  ) {
    return true;
  }
  const ipv4 = parseIpv4(normalized);
  if (ipv4) return isBlockedIpv4(ipv4);
  if (normalized.includes(':')) {
    if (normalized === '::' || normalized === '::1') return true;
    if (/^f[cd]/.test(normalized)) return true;
    if (/^fe[89ab]/.test(normalized)) return true;
    if (/^ff/.test(normalized)) return true;
    if (normalized.startsWith('::ffff:')) {
      const mapped = parseMappedIpv6(normalized.slice(7));
      return mapped ? isBlockedIpv4(mapped) : true;
    }
    // Any other IPv6 literal that is not clearly global is treated as blocked.
    if (/^[0-9a-f:]+$/.test(normalized) && !/^[23]/.test(normalized)) return true;
  }
  return false;
}

/** Validate and normalize a public http(s) project URL (SSRF-safe baseline). */
export function validateProjectUrl(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Tautan proyek tidak valid.');
  const raw = value.trim();
  if (raw.length < 8 || raw.length > MAX_PROJECT_URL_LENGTH) {
    throw new Error('Tautan proyek harus 8–2048 karakter.');
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Format tautan proyek tidak valid.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Tautan proyek hanya boleh menggunakan http atau https.');
  }
  if (url.username || url.password) {
    throw new Error('Tautan proyek tidak boleh memuat kredensial.');
  }
  if (!url.hostname || isBlockedAddress(url.hostname)) {
    throw new Error('Tautan proyek tidak boleh mengarah ke localhost atau alamat internal.');
  }
  return url.toString();
}

export function sanitizeModules(modules: import('@/lib/horizon/types').LearningPathModule[]) {
  return modules.map(m => ({ ...m, status: m.moduleNumber === '01' ? 'active' as const : 'locked' as const,
    statusLabel: m.moduleNumber === '01' ? 'Siap Dimulai' : 'Terkunci',
    checklist: m.checklist?.map(item => ({ ...item, isCompleted: false })),
    gaugePercent: 0,
  }));
}
