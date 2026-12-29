/**
 * Nomadic Compass: The Horizon - Core Heutagogy Types
 * Represents aggregated dashboard state, learners, memory vault,
 * manifestation cycles, and reflections based on PRD v2.5.0.
 */

export interface LearnerProfile {
  id: string;
  displayName: string;
  locale: string;
  timezone: string;
  personaMode: 'sokratis' | 'santai' | 'sarkas';
  schedulerMode: 'fixed' | 'adaptive' | 'hybrid';
  whatsappNumber: string | null;
  streakDays: number;
  activeStartTime: string;
  dndStartTime: string;
}

export interface ManifestationStage {
  id: string;
  stepNumber: string;
  title: string;
  statusLabel: string;
  subtext: string;
  isCompleted?: boolean;
  isActive?: boolean;
  isPending?: boolean;
}

export interface ManifestationCycle {
  cycleNumber: number;
  title: string;
  subtitle: string;
  stages: ManifestationStage[];
}

export interface DailyCompassReflection {
  id: string;
  quote: string;
  attribution: string;
  timeWib: string;
  cognitivePhase: string;
  totalReflectionsCount: number;
  principleTitle: string;
  principleContent: string;
  reflectionSavedNumber: number;
  /** True bila sistem memutuskan quote hari ini perlu dibangkitkan AI di background. */
  dailyQuotePending?: boolean;
  /** Provider yang membangkitkan quote hari ini (`daily_compass_quotes.provider`). */
  dailyQuoteProvider?: string | null;
}

export interface LearningPipelineModule {
  id: string;
  moduleType: 'course' | 'project' | 'review' | 'locked';
  title: string;
  badgeLabel: string;
  badgeVariant: 'success' | 'warning' | 'tertiary' | 'muted';
  description?: string;
  progressPercent?: number;
  metaText?: string;
  retentionBadge?: string;
  lockedReason?: string;
}

export interface RecallVaultItem {
  id: string;
  conceptTitle: string;
  retentionPercent: number;
  category: 'preserved' | 'fading';
  prompt?: string;
  rubric?: string;
  topicId?: string | null;
  topicTitle?: string | null;
  /** True = subtopik sudah selesai diuji (dicoret di Area Materi yang Diuji).
   *  undefined = tidak diketahui (tampil normal, backward compat). */
  isCovered?: boolean;
  isDue: boolean;
}

export interface MemoryVaultSummary {
  preservedCount: number;
  fadingCount: number;
  dueReviewCount: number;
  preservedItems: RecallVaultItem[];
  fadingItems: RecallVaultItem[];
  quickSessionDuration: string;
}

export interface NeuroscienceArchiveItem {
  id: string;
  title: string;
  categoryTag: string;
  readDuration: string;
  snippet: string;
  imageUrl?: string;
}

export interface ActiveCircadianPlan {
  id: string;
  template: string;
  activities: Array<{ name: string; start: string; end: string }>;
  microDurationMinutes: number;
  sleepTarget: string;
  recommendedSlots: Array<{ label: string; start: string; end: string; note?: string }>;
}

export type EmotionalFrictionState = 'Tenang' | 'Lelah' | 'Overwhelmed' | 'Stuck';

export interface EmotionalDynamicsPoint {
  id: string;
  createdAt: string;
  energyLevel: number;
  confidenceRating: number;
  difficultyRating: number;
  emotion: EmotionalFrictionState;
  noteSnippet: string;
  calmScore?: number;
  source?: 'whatsapp_hermes' | 'web_hermes' | 'manual';
}

export interface MentalHealthStatus {
  conditionLabel: string;
  frictionState: EmotionalFrictionState;
  energyLevel: number;
  isReadyForAction: boolean;
  lastReflectedAt: string | null;
}

export interface ContemplationQuote {
  id?: string;
  targetEmotion: EmotionalFrictionState | 'Universal';
  category: string;
  quote: string;
  subQuote?: string;
  authorOrSource?: string;
}

export interface HorizonDashboardData {
  learner: LearnerProfile;
  /** ID topik aktif saat data dashboard diambil — dipakai agar kuis tidak memakai topik lama dari kartu vault. */
  activeTopicId?: string | null;
  manifestation: ManifestationCycle;
  compass: DailyCompassReflection;
  pipeline: LearningPipelineModule[];
  memoryVault: MemoryVaultSummary;
  activeCircadianPlan?: ActiveCircadianPlan | null;
  neuroscience: NeuroscienceArchiveItem;
  mentalStatus: MentalHealthStatus;
  emotionalDynamics: EmotionalDynamicsPoint[];
  contemplationQuotes?: ContemplationQuote[];
  activeContemplationQuote?: ContemplationQuote;
}

export interface SubmitReflectionPayload {
  reflectionNotes: string;
  difficultyRating?: number;
  confidenceRating?: number;
  energyLevel?: number;
  topicId?: string;
  frictionState?: EmotionalFrictionState;
}

export interface SubmitRecallAnswerPayload {
  itemId: string;
  userAnswer: string;
  score: number;
  feedback?: string;
}

export interface SubmitProofPayload {
  missionId?: string;
  mediaUrl: string;
  notes?: string;
}

export interface CompleteProofPayload {
  proofAttemptId?: string;
  missionId?: string;
  socraticAnswer: string;
}

// =============================================================================
// Peta Langkah Belajar (Perencana Target Mandiri) Types
// =============================================================================

export interface LearningPathChecklistItem {
  id: string;
  text: string;
  codeSnippet?: string;
  isCompleted?: boolean;
}

export interface ModuleEvaluationData {
  id?: string;
  question?: string;
  answer?: string;
  feedback?: string;
  score?: number;
  completedAt?: string;
  dialogueHistory?: Array<{
    role: 'hermes' | 'learner';
    text: string;
    timestamp?: string;
  }>;
}

export interface ModuleProofData {
  id?: string;
  imageUrl?: string;
  rubricScore?: number;
  ocrDetectedText?: string;
  socraticQuestion?: string;
  socraticAnswer?: string;
  completedAt?: string;
  status?: string;
}

export interface LearningPathModule {
  id: string;
  moduleNumber: string;
  moduleType: 'course' | 'project' | 'review';
  typeLabel: string;
  title: string;
  description: string;
  status: 'completed' | 'active' | 'locked';
  statusLabel: string;
  durationLabel?: string;
  subtopics?: string[];
  checklist?: LearningPathChecklistItem[];
  gaugePercent?: number;
  gaugePhase?: string;
  deadlineLabel?: string;
  serverConnectionLabel?: string;
  prerequisiteLabel?: string;
  waitingLabel?: string;
  evaluationData?: ModuleEvaluationData;
  proofData?: ModuleProofData;
}

export interface LearningPathSprint {
  sprintNumber: number;
  sprintTitle: string;
  lastUpdatedLabel: string;
  targetGoal: {
    id: string;
    badge: string;
    difficulty: string;
    timeEstimate: string;
    title: string;
    description: string;
    progressPercent: number;
    milestoneRatioLabel: string;
  };
  modules: LearningPathModule[];
}

export interface LearningTargetBacklog {
  id: string;
  statusTag: 'queue' | 'draft';
  statusLabel: string;
  moduleCountLabel: string;
  title: string;
  description: string;
  categoryTag: string;
  categoryIcon: 'brain' | 'network' | 'file-edit';
  ctaLabel: string;
}

export interface ArchivedTargetItem {
  id: string;
  title: string;
  description: string;
  updatedAt?: string;
}

export interface LearningPathsPageData {
  learnerName: string;
  activeTargetCount: number;
  streakDays: number;
  sprint: LearningPathSprint;
  backlog: LearningTargetBacklog[];
  archived?: ArchivedTargetItem[];
  mindfulQuote: {
    text: string;
    consistencyLabel: string;
  };
}
