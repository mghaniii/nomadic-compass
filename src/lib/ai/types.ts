/**
 * Nomadic Compass: Multi-Provider AI Gateway Types
 * Master Specification v2.5.0 - Section 3.1
 * 
 * Free-Tier-First: Cloudflare (A) -> Gemini (B) -> Groq (C) -> Graceful Degradation
 */

export type AiProvider = "cloudflare" | "gemini" | "groq" | "xkiro" | "freellmapi";

export type AiCapability = "text" | "vision" | "stt" | "json" | "tools";

export type MessageRole = "system" | "user" | "assistant" | "tool";

export interface ImageContentPart {
  type: "image_url";
  image_url: {
    url: string; // http(s) URL or data:image/...;base64,...
    detail?: "auto" | "low" | "high";
  };
}

export interface TextContentPart {
  type: "text";
  text: string;
}

export type ChatMessageContent = string | (TextContentPart | ImageContentPart)[];

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

export interface ChatMessage {
  role: MessageRole;
  content: ChatMessageContent;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters: Record<string, unknown>; // JSON Schema
  };
}

export interface FreeLlmApiPolicy {
  /**
   * 'auto-escalate' = coba model utama (auto/auto:smart) dengan soft timeout,
   * lalu eskalasi 1x ke fast model pada kegagalan transient/timeout.
   * 'direct' = satu kali panggilan model utama dengan total timeout.
   */
  mode?: "auto-escalate" | "direct";
  softTimeoutMs?: number;
  fastTimeoutMs?: number;
}

export interface ChatCompletionOptions {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: { type: "text" | "json_object" };
  tools?: ToolDefinition[];
  requiredCapability?: AiCapability;
  timeoutMs?: number;
  preferredProvider?: AiProvider;
  /** Optional model override (e.g., routing to a specific model in unified proxies) */
  model?: string;
  /** Policy provider eksplisit per fitur; menggantikan tebakan dari string model. */
  providerPolicy?: {
    freellmapi?: FreeLlmApiPolicy;
  };
  /** Pengenal pembelajar; bila diisi, AiGateway menerapkan kuota token
   *  per jendela 12 jam WIB (reserve sebelum, settle sesudah panggilan). */
  learnerId?: string | null;
  /** If true, do not fall back to graceful message on total failure; throw error instead */
  throwOnError?: boolean;
}

export interface TokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface AiResponse {
  content: string;
  provider: AiProvider;
  model: string;
  /** Chain-of-thought captured separately by reasoning models, when present */
  reasoning?: string;
  /** True ketika learner melampaui kuota token per-jendela; provider tidak dipanggil */
  isQuotaExceeded?: boolean;
  /** ISO instan reset kuota berikutnya (jendela 12 jam WIB) */
  quotaResetAt?: string;
  quotaRemaining?: number;
  usage?: TokenUsage;
  toolCalls?: ToolCall[];
  finishReason?: string;
  isGracefulFallback?: boolean;
  latencyMs: number;
}

export interface SttOptions {
  audio: Buffer | Blob | Uint8Array;
  filename?: string;
  contentType?: string;
  language?: string; // e.g. 'id' or 'en'
  prompt?: string;
  temperature?: number;
  timeoutMs?: number;
}

export interface SttResponse {
  text: string;
  provider: AiProvider;
  model: string;
  durationSeconds?: number;
  language?: string;
  latencyMs: number;
}

export type CircuitBreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerStatus {
  state: CircuitBreakerState;
  consecutiveFailures: number;
  lastFailureTime?: number;
  nextAllowedAttemptTime?: number;
}

export interface ProviderConfig {
  provider: AiProvider;
  enabled: boolean;
  textModel: string;
  visionModel?: string;
  sttModel?: string;
  capabilities: readonly AiCapability[];
  priority: number; // Lower number = higher priority (1: Cloudflare, 2: Gemini, 3: Groq)
}
