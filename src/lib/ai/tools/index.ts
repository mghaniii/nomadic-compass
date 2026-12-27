import type { SupabaseClient } from '@supabase/supabase-js';
import type { ChatMessage, ToolCall, ToolDefinition } from '@/lib/ai/types';
import type { PublicZenQuiz } from '@/lib/horizon/zen-quiz-types';
import {
  executeStartZenFocusQuiz,
  START_ZEN_FOCUS_QUIZ_TOOL_NAME,
  startZenFocusQuizArgsSchema,
  startZenFocusQuizToolDefinition,
  type ZenQuizToolContext,
} from './start-zen-focus-quiz';

export interface ToolContext extends ZenQuizToolContext {
  db: SupabaseClient;
  learnerId: string;
  activeTopicId: string | null;
  activeTopicTitle?: string | null;
}

export interface ZenQuizStartedArtifact {
  publicQuiz: PublicZenQuiz;
  isFallback: boolean;
  toolName: typeof START_ZEN_FOCUS_QUIZ_TOOL_NAME;
}

export interface HermesToolExecutionResult {
  forModel: Record<string, unknown>;
  artifact?: {
    publicQuiz: PublicZenQuiz;
    isFallback: boolean;
  };
}

interface HermesToolRegistryEntry {
  definition: ToolDefinition;
  schema: { safeParse: (args: unknown) => { success: true; data: unknown } | { success: false; error: { issues: Array<{ message?: string }> } } };
  execute: (ctx: ToolContext, args: unknown) => Promise<HermesToolExecutionResult>;
}

const TOOL_REGISTRY: Record<string, HermesToolRegistryEntry> = {
  [START_ZEN_FOCUS_QUIZ_TOOL_NAME]: {
    definition: startZenFocusQuizToolDefinition,
    schema: startZenFocusQuizArgsSchema,
    execute: (ctx, args) =>
      executeStartZenFocusQuiz(
        ctx,
        args as Parameters<typeof executeStartZenFocusQuiz>[1]
      ),
  },
};

/** Batas loop tool per request (PRD §4.2: maksimum 5; default fitur ini 2). */
export function getMaxHermesToolCalls(): number {
  const raw = Number(process.env.MAX_HERMES_TOOL_CALLS);
  if (!Number.isFinite(raw) || raw <= 0) return 2;
  return Math.max(1, Math.min(5, Math.floor(raw)));
}

export function getHermesToolDefinitions(): ToolDefinition[] {
  return Object.values(TOOL_REGISTRY).map((entry) => entry.definition);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function errorResult(code: string, message: string): HermesToolExecutionResult {
  return { forModel: { ok: false, code, message } };
}

/**
 * Validasi argumen (Zod) → eksekusi tool → hasil allowlist untuk model.
 * Tidak pernah melempar: error diubah menjadi hasil terstruktur agar model
 * bisa meminta klarifikasi ke pembelajar.
 */
export async function executeHermesToolCall(
  name: string,
  rawArguments: string | Record<string, unknown> | null | undefined,
  ctx: ToolContext
): Promise<HermesToolExecutionResult> {
  const entry = TOOL_REGISTRY[name];
  if (!entry) {
    console.warn('[horizon/chat][tool] unknown tool requested:', name);
    return errorResult(
      'UNKNOWN_TOOL',
      'Tool tidak dikenali dan tidak dijalankan.'
    );
  }

  let parsedArgs: unknown = {};
  if (typeof rawArguments === 'string') {
    const trimmed = rawArguments.trim();
    if (trimmed.length > 0) {
      try {
        parsedArgs = JSON.parse(trimmed);
      } catch {
        return errorResult(
          'INVALID_ARGUMENTS',
          'Argumen tool bukan JSON yang valid.'
        );
      }
    }
  } else if (rawArguments !== null && rawArguments !== undefined) {
    parsedArgs = rawArguments;
  }

  if (!isRecord(parsedArgs)) {
    return errorResult(
      'INVALID_ARGUMENTS',
      'Argumen tool harus berupa objek JSON.'
    );
  }

  const validated = entry.schema.safeParse(parsedArgs);
  if (!validated.success) {
    return errorResult(
      'INVALID_ARGUMENTS',
      validated.error.issues[0]?.message || 'Argumen tool tidak valid.'
    );
  }

  try {
    return await entry.execute(ctx, validated.data);
  } catch (error) {
    console.error(
      `[horizon/chat][tool] ${name} execution error:`,
      error instanceof Error ? error.message : String(error)
    );
    return errorResult(
      'INTERNAL_ERROR',
      'Terjadi kesalahan tak terduga saat menjalankan tool.'
    );
  }
}

export interface HermesToolRunResult {
  processedCalls: ToolCall[];
  toolMessages: ChatMessage[];
  quizStarted?: ZenQuizStartedArtifact;
}

/**
 * Jalankan tool_calls dari satu respons model (dibatasi `maxCalls`).
 * Call duplikat untuk tool kuis ditolak agar tidak membakar kuota.
 */
export async function runHermesToolCalls(
  toolCalls: ToolCall[],
  ctx: ToolContext,
  maxCalls: number = getMaxHermesToolCalls()
): Promise<HermesToolRunResult> {
  const processedCalls: ToolCall[] = [];
  const toolMessages: ChatMessage[] = [];
  const attemptedToolNames = new Set<string>();
  let quizStarted: ZenQuizStartedArtifact | undefined;

  for (const call of toolCalls) {
    if (processedCalls.length >= maxCalls) break;
    const name = call.function?.name || '';
    const callId = call.id || `call_${processedCalls.length + 1}`;

    let outcome: HermesToolExecutionResult;
    if (attemptedToolNames.has(name) && TOOL_REGISTRY[name]) {
      outcome = errorResult(
        'DUPLICATE_TOOL_CALL',
        'Tool ini sudah dipanggil pada giliran yang sama; gunakan hasil sebelumnya.'
      );
    } else {
      attemptedToolNames.add(name);
      outcome = await executeHermesToolCall(name, call.function?.arguments, ctx);
    }

    if (outcome.artifact && !quizStarted) {
      quizStarted = {
        publicQuiz: outcome.artifact.publicQuiz,
        isFallback: outcome.artifact.isFallback,
        toolName: START_ZEN_FOCUS_QUIZ_TOOL_NAME,
      };
    }

    processedCalls.push({
      id: callId,
      type: 'function',
      function: {
        name,
        arguments:
          typeof call.function?.arguments === 'string'
            ? call.function.arguments
            : JSON.stringify(call.function?.arguments ?? {}),
      },
    });
    toolMessages.push({
      role: 'tool',
      tool_call_id: callId,
      content: JSON.stringify(outcome.forModel),
    });
  }

  return { processedCalls, toolMessages, quizStarted };
}
