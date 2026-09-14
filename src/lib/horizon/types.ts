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
}

export interface MemoryVaultSummary {
  preservedCount: number;
  fadingCount: number;
  preservedItems: RecallVaultItem[];
  fadingItems: RecallVaultItem[];
  quickSessionDuration: string;
}

export interface CircadianRhythmStatus {
  screenTimeFormatted: string;
  screenTimeLimit: string;
  focusStateLabel: string;
  pomodoroCadence: string;
  breakTimeLeft: string;
  breakExerciseAdvice: string;
}

export interface NeuroscienceArchiveItem {
  id: string;
  title: string;
  categoryTag: string;
  readDuration: string;
  snippet: string;
  imageUrl?: string;
}

export interface HorizonDashboardData {
  learner: LearnerProfile;
  manifestation: ManifestationCycle;
  compass: DailyCompassReflection;
  pipeline: LearningPipelineModule[];
  memoryVault: MemoryVaultSummary;
  circadian: CircadianRhythmStatus;
  neuroscience: NeuroscienceArchiveItem;
}

export interface SubmitReflectionPayload {
  reflectionNotes: string;
  difficultyRating?: number;
  confidenceRating?: number;
  energyLevel?: number;
  topicId?: string;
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
  checklist?: LearningPathChecklistItem[];
  gaugePercent?: number;
  gaugePhase?: string;
  deadlineLabel?: string;
  serverConnectionLabel?: string;
  prerequisiteLabel?: string;
  waitingLabel?: string;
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

export interface LearningPathsPageData {
  learnerName: string;
  activeTargetCount: number;
  streakDays: number;
  sprint: LearningPathSprint;
  backlog: LearningTargetBacklog[];
  mindfulQuote: {
    text: string;
    consistencyLabel: string;
  };
}
