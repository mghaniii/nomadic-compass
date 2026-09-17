export interface SocraticQaLog {
  question?: string;
  answer?: string;
}

export interface WorkspaceProofData {
  imageUrl?: string;
  rubricScore?: number;
  ocrDetectedText?: string;
  socraticQaLog?: SocraticQaLog;
  completedAt?: string;
  status?: string;
  observations?: string;
}

export interface SocraticDialogueTurnItem {
  role: 'hermes' | 'learner';
  text: string;
  timestamp?: string;
}

export interface WorkspaceEvaluationData {
  question?: string;
  answer?: string;
  feedback?: string;
  score?: number;
  completedAt?: string;
  criticalMisconception?: string | null;
  dialogueHistory?: SocraticDialogueTurnItem[];
  coveredSubtopics?: string[];
  /** Sub-topik dari hasil AI breakdown Modul 01 — kurikulum Sokratis spesifik topik */
  socraticSubtopics?: string[];
}

export interface WorkspaceRetentionData {
  currentScore?: number; // 0.0 - 1.0 (1.0 = 100%)
  lastReviewed?: string;
  nextReviewDue?: string;
  isMemoryFogCleared?: boolean;
}

export interface WorkspaceChecklistItem {
  id: string;
  text: string;
  isCompleted?: boolean;
  codeSnippet?: string;
}

export interface WorkspaceModuleData {
  id: string;
  moduleNumber: string; // '01' | '02' | '03'
  moduleType: 'course' | 'project' | 'review';
  typeLabel: string;
  title: string;
  description: string;
  status: 'completed' | 'active' | 'locked';
  statusLabel: string;
  completedAt?: string;
  xpAwarded?: number;
  proofData?: WorkspaceProofData;
  evaluationData?: WorkspaceEvaluationData;
  retentionData?: WorkspaceRetentionData;
  checklist?: WorkspaceChecklistItem[];
  durationLabel?: string;
}

export interface WorkspaceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  moduleData: WorkspaceModuleData | null;
  topicTitle?: string;
  topicId?: string;
  onNextModule?: () => void;
  onStartRecallTest?: () => void;
  onAudioAnswer?: () => void;
}
