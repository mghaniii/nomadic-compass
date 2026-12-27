import { z } from 'zod';
import type { ToolDefinition } from '@/lib/ai/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  startZenFocusQuiz,
  ZenQuizStartError,
} from '@/lib/horizon/zen-quiz-service';
import { sanitizeSignalLabel } from '@/lib/horizon/zen-quiz-adaptive';
import type { PublicZenQuiz } from '@/lib/horizon/zen-quiz-types';

export const START_ZEN_FOCUS_QUIZ_TOOL_NAME = 'start_zen_focus_quiz';

export interface ZenQuizToolContext {
  db: SupabaseClient;
  learnerId: string;
  activeTopicId: string | null;
  activeTopicTitle?: string | null;
}

export interface ZenQuizToolArtifact {
  publicQuiz: PublicZenQuiz;
  isFallback: boolean;
}

export interface ZenQuizToolExecutionResult {
  forModel: Record<string, unknown>;
  artifact?: ZenQuizToolArtifact;
}

/** Argumen dari model: divalidasi ketat sebelum menyentuh database. */
export const startZenFocusQuizArgsSchema = z
  .object({
    topicId: z.preprocess(
      (value) => (value === null || value === '' ? undefined : value),
      z.string().uuid('topicId harus UUID valid').optional()
    ),
    topicTitle: z.preprocess(
      (value) => {
        if (typeof value !== 'string') return value === null ? undefined : value;
        const trimmed = value.trim();
        return trimmed.length === 0 ? undefined : trimmed;
      },
      z.string().max(200, 'topicTitle maksimal 200 karakter').optional()
    ),
  })
  .strict();

export type StartZenFocusQuizArgs = z.infer<typeof startZenFocusQuizArgsSchema>;

/**
 * Native function-calling definition. Model hanya boleh memilih topik dari
 * katalog yang diberikan di prompt; server tetap memverifikasi kepemilikan.
 */
export const startZenFocusQuizToolDefinition: ToolDefinition = {
  type: 'function',
  function: {
    name: START_ZEN_FOCUS_QUIZ_TOOL_NAME,
    description:
      'Menyiapkan kuis Zen Focus (3 soal pilihan ganda + 1 esai) untuk topik milik pembelajar. ' +
      'Panggil saat pembelajar meminta kuis atau uji pemahaman. ' +
      'Jika pembelajar tidak menyebut topik, gunakan topik aktif dari konteks. ' +
      'Jika menyebut topik lain, gunakan topicId dari katalog topik pembelajar. Jangan mengarang ID.',
    parameters: {
      type: 'object',
      properties: {
        topicId: {
          type: 'string',
          description:
            'ID topik (UUID) dari katalog topik pembelajar. Opsional; jika kosong server memakai topik aktif.',
        },
        topicTitle: {
          type: 'string',
          description:
            'Judul topik yang disebut pembelajar (informasional; judul otoritatif dari database). Maksimal 200 karakter.',
        },
      },
      additionalProperties: false,
    },
  },
};

function toolError(
  code: string,
  message: string
): ZenQuizToolExecutionResult {
  return {
    forModel: { ok: false, code, message },
  };
}

async function fetchLearnerTopic(
  db: SupabaseClient,
  learnerId: string,
  topicId: string
): Promise<{ id: string; title: string } | null> {
  const { data, error } = await db
    .from('topics')
    .select('id, title')
    .eq('id', topicId)
    .eq('learner_id', learnerId)
    .maybeSingle();
  if (error) {
    throw new ZenQuizStartError(
      'INTERNAL_ERROR',
      'Gagal memverifikasi topik pembelajar.'
    );
  }
  if (!data || typeof data.id !== 'string' || typeof data.title !== 'string') {
    return null;
  }
  return { id: data.id, title: data.title };
}

export async function executeStartZenFocusQuiz(
  ctx: ZenQuizToolContext,
  args: StartZenFocusQuizArgs
): Promise<ZenQuizToolExecutionResult> {
  let resolvedTopicId: string;
  let resolvedTopicTitle: string;

  if (args.topicId) {
    const topic = await fetchLearnerTopic(ctx.db, ctx.learnerId, args.topicId);
    if (!topic) {
      return toolError(
        'TOPIC_NOT_FOUND',
        'Topik tidak ditemukan atau bukan milik akun ini. Pilih topik dari katalog yang tersedia.'
      );
    }
    resolvedTopicId = topic.id;
    resolvedTopicTitle = topic.title;
  } else {
    if (!ctx.activeTopicId) {
      return toolError(
        'TOPIC_NOT_FOUND',
        'Tidak ada topik aktif. Pilih topik dari katalog terlebih dahulu.'
      );
    }

    let activeTopic: { id: string; title: string } | null = null;
    if (ctx.activeTopicTitle && ctx.activeTopicId) {
      activeTopic = {
        id: ctx.activeTopicId,
        title: ctx.activeTopicTitle,
      };
    } else {
      activeTopic = await fetchLearnerTopic(
        ctx.db,
        ctx.learnerId,
        ctx.activeTopicId
      );
    }
    if (!activeTopic) {
      return toolError(
        'TOPIC_NOT_FOUND',
        'Topik aktif tidak ditemukan atau bukan milik akun ini.'
      );
    }

    if (args.topicTitle) {
      const requested = args.topicTitle.trim().toLowerCase();
      const active = activeTopic.title.trim().toLowerCase();
      if (requested !== active) {
        return toolError(
          'TOPIC_ID_REQUIRED',
          'Judul topik yang disebut berbeda dari topik aktif. Sebutkan topik dari katalog dengan ID-nya.'
        );
      }
    }

    resolvedTopicId = activeTopic.id;
    resolvedTopicTitle = activeTopic.title;
  }

  try {
    const { publicQuiz, isFallback } = await startZenFocusQuiz({
      db: ctx.db,
      learnerId: ctx.learnerId,
      topicId: resolvedTopicId,
      fallbackToLatest: false,
    });

    const safeTitle =
      sanitizeSignalLabel(publicQuiz.topicTitle || resolvedTopicTitle) ||
      sanitizeSignalLabel(resolvedTopicTitle) ||
      'Topik';

    return {
      forModel: {
        ok: true,
        topicId: publicQuiz.topicId,
        topicTitle: safeTitle,
        mcqCount: publicQuiz.questions.mcqs.length,
        essayCount: 1,
        ...(isFallback ? { practiceOnlyHint: true } : {}),
      },
      artifact: {
        publicQuiz,
        isFallback,
      },
    };
  } catch (error) {
    if (error instanceof ZenQuizStartError) {
      return toolError(error.code, error.message);
    }
    console.error(
      '[horizon/chat][tool] start_zen_focus_quiz failed:',
      error instanceof Error ? error.message : String(error)
    );
    return toolError(
      'INTERNAL_ERROR',
      'Terjadi kesalahan tak terduga saat menyiapkan kuis. Silakan coba lagi.'
    );
  }
}
