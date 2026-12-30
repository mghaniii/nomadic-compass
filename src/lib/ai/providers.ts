/**
 * Nomadic Compass: Multi-Provider Adapters (A: Cloudflare, B: Gemini, C: Groq)
 * Master Specification v2.5.0 - Section 3.1.2 & 3.1.3
 *
 * Lazy-loaded clients with no top-level side effects.
 */

import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionMessageParam,
} from "openai/resources/chat/completions";
import { extractReasoning } from "./reasoning";
import {
  AiCapability,
  AiProvider,
  AiResponse,
  ChatCompletionOptions,
  ChatMessage,
  SttOptions,
  SttResponse,
} from "./types";

export interface ProviderAdapter {
  readonly provider: AiProvider;
  readonly defaultTextModel: string;
  readonly defaultVisionModel?: string;
  readonly defaultSttModel?: string;
  supports(capability: AiCapability): boolean;
  isConfigured(): boolean;
  chat(options: ChatCompletionOptions): Promise<AiResponse>;
  transcribe?(options: SttOptions): Promise<SttResponse>;
}

// Convert internal ChatMessage[] to OpenAI ChatCompletionMessageParam[]
export function formatOpenAiMessages(messages: ChatMessage[]): ChatCompletionMessageParam[] {
  return messages.map((m): ChatCompletionMessageParam => {
    if (m.role === "tool") {
      return {
        role: "tool",
        content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
        tool_call_id: m.tool_call_id || "call_default",
      };
    }

    if (m.role === "assistant") {
      return {
        role: "assistant",
        content: typeof m.content === "string" ? m.content : null,
        tool_calls: m.tool_calls && m.tool_calls.length > 0
          ? m.tool_calls.map((tc) => ({
              id: tc.id,
              type: "function" as const,
              function: {
                name: tc.function.name,
                arguments: tc.function.arguments,
              },
            }))
          : undefined,
      };
    }

    if (m.role === "system") {
      const textContent = typeof m.content === "string"
        ? m.content
        : m.content
            .filter((c) => c.type === "text")
            .map((c) => (c as { text: string }).text)
            .join("\n");
      return {
        role: "system",
        content: textContent,
      };
    }

    // User message (supports multimodal)
    if (typeof m.content === "string") {
      return {
        role: "user",
        content: m.content,
      };
    }

    const parts = m.content.map((part) => {
      if (part.type === "text") {
        return { type: "text" as const, text: part.text };
      }
      return {
        type: "image_url" as const,
        image_url: {
          url: part.image_url.url,
          detail: part.image_url.detail || "auto",
        },
      };
    });

    return {
      role: "user",
      content: parts,
    };
  });
}

// ============================================================================
// PROVIDER A: Cloudflare Workers AI (Primary)
// ============================================================================
export class CloudflareAdapter implements ProviderAdapter {
  public readonly provider: AiProvider = "cloudflare";
  public readonly defaultTextModel =
    process.env.CLOUDFLARE_AI_MODEL || "@cf/zai-org/glm-4.7-flash";
  public readonly defaultVisionModel =
    process.env.CLOUDFLARE_VISION_MODEL || "@cf/google/gemma-4-26b-a4b-it";

  public supports(capability: AiCapability): boolean {
    // Cloudflare Workers AI supports text, vision, and json
    return capability === "text" || capability === "vision" || capability === "json";
  }

  public isConfigured(): boolean {
    return Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
  }

  public async chat(options: ChatCompletionOptions): Promise<AiResponse> {
    const startTime = Date.now();
    const token = process.env.CLOUDFLARE_API_TOKEN;
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

    if (!token || !accountId) {
      throw new Error("Cloudflare Workers AI credentials missing (CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID).");
    }

    const isVision = options.requiredCapability === "vision" ||
      options.messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image_url"));

    const model = isVision ? this.defaultVisionModel : this.defaultTextModel;

    // Use Cloudflare OpenAI-compatible endpoint
    const client = new OpenAI({
      apiKey: token,
      baseURL: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`,
      timeout: options.timeoutMs ?? 25_000,
    });

    const openAiMessages = formatOpenAiMessages(options.messages);

    const completion = await client.chat.completions.create({
      model,
      messages: openAiMessages,
      temperature: options.temperature ?? 0.4,
      max_tokens: options.maxTokens,
      response_format: options.responseFormat?.type === "json_object" ? { type: "json_object" } : undefined,
    });

    const choice = completion.choices?.[0];
    const content = choice?.message?.content || "";
    const latencyMs = Date.now() - startTime;

    return {
      content,
      provider: this.provider,
      model,
      usage: {
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        totalTokens: completion.usage?.total_tokens,
      },
      finishReason: choice?.finish_reason || "stop",
      latencyMs,
    };
  }
}

// ============================================================================
// PROVIDER B: Google Gemini Developer API (Secondary / Failover)
// ============================================================================
export class GeminiAdapter implements ProviderAdapter {
  public readonly provider: AiProvider = "gemini";
  public readonly defaultTextModel =
    process.env.GEMINI_MODEL || "gemini-2.0-flash";
  public readonly defaultVisionModel =
    process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || "gemini-2.0-flash";

  public supports(capability: AiCapability): boolean {
    // Gemini supports text, vision, json, tools
    return capability === "text" || capability === "vision" || capability === "json" || capability === "tools";
  }

  public isConfigured(): boolean {
    return Boolean(process.env.GEMINI_API_KEY);
  }

  public async chat(options: ChatCompletionOptions): Promise<AiResponse> {
    const startTime = Date.now();
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      throw new Error("Google Gemini API credentials missing (GEMINI_API_KEY).");
    }

    const isVision = options.requiredCapability === "vision" ||
      options.messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image_url"));

    const model = isVision ? this.defaultVisionModel : this.defaultTextModel;

    const client = new OpenAI({
      apiKey,
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
      timeout: options.timeoutMs ?? 25_000,
    });

    const openAiMessages = formatOpenAiMessages(options.messages);

    const toolsParam = options.tools?.map((t) => ({
      type: "function" as const,
      function: {
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters,
      },
    }));

    const completion = await client.chat.completions.create({
      model,
      messages: openAiMessages,
      temperature: options.temperature ?? 0.4,
      max_tokens: options.maxTokens,
      response_format: options.responseFormat?.type === "json_object" ? { type: "json_object" } : undefined,
      tools: toolsParam,
    });

    const choice = completion.choices?.[0];
    const content = choice?.message?.content || "";
    const latencyMs = Date.now() - startTime;

    const rawToolCalls = choice?.message?.tool_calls || [];
    const toolCalls = rawToolCalls
      .filter((tc): tc is typeof tc & { type: "function"; function: { name: string; arguments: string } } =>
        tc.type === "function" && "function" in tc && Boolean(tc.function)
      )
      .map((tc) => ({
        id: tc.id,
        type: "function" as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    return {
      content,
      provider: this.provider,
      model,
      usage: {
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        totalTokens: completion.usage?.total_tokens,
      },
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: choice?.finish_reason || "stop",
      latencyMs,
    };
  }
}

// ============================================================================
// PROVIDER C: Groq Free Tier (Tertiary Text + Primary STT)
// ============================================================================
export class GroqAdapter implements ProviderAdapter {
  public readonly provider: AiProvider = "groq";
  public readonly defaultTextModel =
    process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  public readonly defaultSttModel =
    process.env.GROQ_STT_MODEL || "whisper-large-v3-turbo";

  public supports(capability: AiCapability): boolean {
    // Groq supports text, json, tools, and stt. Groq explicitly does NOT support vision.
    return capability === "text" || capability === "json" || capability === "tools" || capability === "stt";
  }

  public isConfigured(): boolean {
    return Boolean(process.env.GROQ_API_KEY);
  }

  public async chat(options: ChatCompletionOptions): Promise<AiResponse> {
    const startTime = Date.now();
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      throw new Error("Groq API credentials missing (GROQ_API_KEY).");
    }

    if (options.requiredCapability === "vision") {
      throw new Error("Groq does not support multimodal / vision tasks (PRD §3.1.3).");
    }

    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.groq.com/openai/v1",
      timeout: options.timeoutMs ?? 25_000,
    });

    const openAiMessages = formatOpenAiMessages(options.messages);

    const toolsParam = options.tools?.map((t) => ({
      type: "function" as const,
      function: {
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters,
      },
    }));

    const candidateModels = Array.from(new Set([
      this.defaultTextModel,
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b",
      "openai/gpt-oss-20b",
      "llama-3.3-70b-versatile",
    ]));

    let completion: any;
    let usedModel = this.defaultTextModel;
    let lastError: unknown;

    for (const modelCandidate of candidateModels) {
      try {
        completion = await client.chat.completions.create({
          model: modelCandidate,
          messages: openAiMessages,
          temperature: options.temperature ?? 0.4,
          max_tokens: options.maxTokens,
          response_format: options.responseFormat?.type === "json_object" ? { type: "json_object" } : undefined,
          tools: toolsParam,
        });
        usedModel = modelCandidate;
        break;
      } catch (err: any) {
        lastError = err;
        if (err?.status === 404 || err?.message?.includes("does not exist")) {
          console.warn(`[GroqAdapter] Model ${modelCandidate} unavailable, trying next candidate...`);
          continue;
        }
        throw err;
      }
    }

    if (!completion) {
      throw (lastError instanceof Error ? lastError : new Error("No Groq model candidates succeeded."));
    }

    const choice = completion.choices?.[0];
    const content = choice?.message?.content || "";
    const latencyMs = Date.now() - startTime;

    const rawToolCalls: any[] = (choice?.message as any)?.tool_calls || [];
    const toolCalls = rawToolCalls
      .filter((tc: any): tc is { id: string; type: "function"; function: { name: string; arguments: string } } =>
        tc?.type === "function" && Boolean(tc?.function)
      )
      .map((tc: any) => ({
        id: tc.id,
        type: "function" as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    return {
      content,
      provider: this.provider,
      model: usedModel || this.defaultTextModel,
      usage: {
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        totalTokens: completion.usage?.total_tokens,
      },
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: choice?.finish_reason || "stop",
      latencyMs,
    };
  }

  public async transcribe(options: SttOptions): Promise<SttResponse> {
    const startTime = Date.now();
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      throw new Error("Groq API credentials missing for STT (GROQ_API_KEY).");
    }

    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.groq.com/openai/v1",
      timeout: options.timeoutMs ?? 30_000,
    });

    // Convert Buffer / Blob to File object
    let fileObj: File;
    const filename = options.filename || "audio.ogg";
    const contentType = options.contentType || "audio/ogg";

    if (options.audio instanceof Blob) {
      fileObj = new File([options.audio], filename, { type: contentType });
    } else {
      const audioBuffer = Buffer.isBuffer(options.audio)
        ? options.audio
        : Buffer.from(options.audio);
      fileObj = new File([audioBuffer as unknown as BlobPart], filename, { type: contentType });
    }

    const transcription = await client.audio.transcriptions.create({
      file: fileObj,
      model: this.defaultSttModel,
      language: options.language || "id",
      prompt: options.prompt,
      temperature: options.temperature ?? 0.0,
    });

    const latencyMs = Date.now() - startTime;

    return {
      text: transcription.text,
      provider: this.provider,
      model: this.defaultSttModel,
      language: options.language || "id",
      latencyMs,
    };
  }
}

// ============================================================================
// PROVIDER D: xkiro (Alibaba Qwen3-VL Vision Language Model)
// ============================================================================
export class XKiroAdapter implements ProviderAdapter {
  public readonly provider: AiProvider = "xkiro";
  public readonly defaultTextModel =
    process.env.XKIRO_TEXT_MODEL || "qwen/qwen3.8-max:free";
  public readonly defaultVisionModel =
    process.env.XKIRO_VISION_MODEL || "qwen/qwen3-vl-plus:free";

  public supports(capability: AiCapability): boolean {
    return capability === "text" || capability === "vision" || capability === "json" || capability === "tools";
  }

  private getApiKey(): string {
    if (process.env.XKIRO_API_KEY) return process.env.XKIRO_API_KEY;
    for (const [key, val] of Object.entries(process.env)) {
      if (key.includes('XKIRO_API_KEY') && val) return val;
    }
    return 'free-tier';
  }

  public isConfigured(): boolean {
    return Boolean(this.getApiKey() !== 'free-tier' || process.env.XKIRO_BASE_URL);
  }

  public async chat(options: ChatCompletionOptions): Promise<AiResponse> {
    const startTime = Date.now();
    const apiKey = this.getApiKey();
    const baseURL = process.env.XKIRO_BASE_URL || "https://api.xkiro.com/v1";

    const isVision =
      options.requiredCapability === "vision" ||
      options.messages.some(
        (m) =>
          Array.isArray(m.content) &&
          m.content.some((c) => c.type === "image_url")
      );

    const client = new OpenAI({
      apiKey,
      baseURL,
      timeout: options.timeoutMs ?? 35_000,
    });

    const openAiMessages = formatOpenAiMessages(options.messages);

    const toolsParam = options.tools?.map((t) => ({
      type: "function" as const,
      function: {
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters,
      },
    }));

    // Tiered local candidate models: Qwen 3.8 Max (Primary) -> Atria-Dawn-Preview (Secondary) -> Atria-100m
    const candidateModels = isVision
      ? [this.defaultVisionModel, "qwen/qwen3-vl-plus:free"]
      : Array.from(new Set([
          options.model || this.defaultTextModel,
          process.env.XKIRO_TEXT_MODEL || "qwen/qwen3.8-max:free",
        "Atria-Dawn",

          "atria-100mfree",
        ]));

    let completion: any;
    let usedModel = candidateModels[0];
    let lastError: unknown;

    for (const modelCandidate of candidateModels) {
      try {
        completion = await client.chat.completions.create({
          model: modelCandidate,
          messages: openAiMessages,
          temperature: options.temperature ?? 0.3,
          max_tokens: options.maxTokens,
          response_format:
            options.responseFormat?.type === "json_object"
              ? { type: "json_object" }
              : undefined,
          tools: toolsParam,
        });
        usedModel = modelCandidate;
        break;
      } catch (err: any) {
        lastError = err;
        console.warn(`[XKiroAdapter] Model ${modelCandidate} failed: ${err?.message || err}. Falling back to next local router candidate...`);
      }
    }

    if (!completion) {
      throw (lastError instanceof Error ? lastError : new Error("All local router candidate models failed."));
    }

    const choice = completion.choices?.[0];
    const content = choice?.message?.content || "";
    const latencyMs = Date.now() - startTime;

    const rawToolCalls: any[] = (choice?.message as any)?.tool_calls || [];
    const toolCalls = rawToolCalls
      .filter(
        (tc: any): tc is { id: string; type: "function"; function: { name: string; arguments: string } } =>
          tc?.type === "function" && Boolean(tc?.function)
      )
      .map((tc: any) => ({
        id: tc.id,
        type: "function" as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    return {
      content,
      provider: this.provider,
      model: usedModel || candidateModels[0],
      usage: {
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        totalTokens: completion.usage?.total_tokens,
      },
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: choice?.finish_reason || "stop",
      latencyMs,
    };
  }
}

// ============================================================================
// PROVIDER E: FreeLLMAPI (Self-Hosted OpenAI-Compatible Router — Final Fallback)
// ============================================================================
// The upstream router fails over across its own free-provider fleet, so this
// adapter sends exactly one request and never retries model candidates locally.
export function resolveFreeLlmApiBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  return /(^|\/)v1$/.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

function envPositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

/** Model auto yang lambat dieskalasi ke tier cepat ini saat timeout/transient 5xx. */
export const FREELLMAPI_DEFAULT_FAST_MODEL = "auto:fast";

function isTransientFreeLlmFailure(err: unknown, message: string): boolean {
  const status =
    typeof (err as { status?: unknown } | null)?.status === "number"
      ? ((err as { status: number }).status)
      : undefined;
  if (status !== undefined) return status === 408 || status === 429 || status >= 500;
  return /timeout|timed out|abort|ETIMEDOUT|ECONNRESET|ECONNREFUSED|socket hang up|5\d\d|overloaded|temporarily unavailable/i.test(
    message
  );
}

export class FreeLlmApiAdapter implements ProviderAdapter {
  public readonly provider: AiProvider = "freellmapi";
  public readonly defaultTextModel =
    process.env.FREELLMAPI_MODEL || "auto";
  public readonly defaultVisionModel =
    process.env.FREELLMAPI_VISION_MODEL || process.env.FREELLMAPI_MODEL || "auto";
  public readonly defaultFastModel =
    process.env.FREELLMAPI_FAST_MODEL || FREELLMAPI_DEFAULT_FAST_MODEL;

  public supports(capability: AiCapability): boolean {
    return capability === "text" || capability === "vision" || capability === "json" || capability === "tools";
  }

  public isConfigured(): boolean {
    return Boolean(process.env.FREELLMAPI_BASE_URL && process.env.FREELLMAPI_API_KEY);
  }

  public async chat(options: ChatCompletionOptions): Promise<AiResponse> {
    const startTime = Date.now();
    const apiKey = process.env.FREELLMAPI_API_KEY;
    const baseURL = resolveFreeLlmApiBase(process.env.FREELLMAPI_BASE_URL || "");

    if (!apiKey || !baseURL) {
      throw new Error("FreeLLMAPI router credentials missing (FREELLMAPI_BASE_URL / FREELLMAPI_API_KEY).");
    }

    // Total anggaran satu panggilan: parameter pemanggil > env > 45s default.
    // Router melakukan failover internal, jadi jangan membiarkan satu panggilan
    // menghabiskan seluruh batas waktu serverless (~60s di Vercel Hobby).
    const totalBudget = options.timeoutMs ?? envPositiveInt(process.env.FREELLMAPI_TIMEOUT_MS, 45_000);
    const policy = options.providerPolicy?.freellmapi;
    const softTimeout =
      policy?.softTimeoutMs ?? envPositiveInt(process.env.FREELLMAPI_SOFT_TIMEOUT_MS, 15_000);
    const fastTimeout =
      policy?.fastTimeoutMs ?? envPositiveInt(process.env.FREELLMAPI_FAST_TIMEOUT_MS, 10_000);

    const isVision = options.requiredCapability === "vision" ||
      options.messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image_url"));

    const primaryModel = options.model || (isVision ? this.defaultVisionModel : this.defaultTextModel);
    // Policy eksplisit per fitur (mis. kuis) mengalahkan inference dari string
    // model. Tanpa policy, pertahankan perilaku lama: hanya tier auto/auto:smart
    // tanpa `options.model` yang dieskalasi; model konkret tidak ditimpa diam-diam.
    const canEscalate = policy
      ? policy.mode === "auto-escalate" && this.defaultFastModel !== primaryModel
      : !options.model &&
        this.defaultFastModel !== primaryModel &&
        (primaryModel === "auto" || primaryModel === "auto:smart");
    const firstTimeout = canEscalate ? Math.min(totalBudget, softTimeout) : totalBudget;

    const openAiMessages = formatOpenAiMessages(options.messages);

    const toolsParam = options.tools?.map((t) => ({
      type: "function" as const,
      function: {
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters,
      },
    }));

    const callOnce = (model: string, timeout: number) => {
      const client = new OpenAI({
        apiKey,
        baseURL,
        timeout,
        // Zero: eskalasi cepat & failover ditangani eksplisit di bawah / AiGateway,
        // bukan SDK retry buta yang mengulang upstream lambat yang sama.
        maxRetries: 0,
      });
      return client.chat.completions
        .create({
          model,
          messages: openAiMessages,
          temperature: options.temperature ?? 0.4,
          max_tokens: options.maxTokens,
          // Router FreeLLMAPI melempar ke banyak upstream gratis yang sering
          // menolak parameter response_format=json_object (HTTP error sebelum
          // menghasilkan teks). Format JSON dijaga oleh prompt + parser + quality
          // gate deterministik di pemanggil, bukan oleh JSON mode upstream.
          tools: toolsParam,
        })
        .withResponse();
    };

    let usedModel = primaryModel;
    let completion: ChatCompletion;
    let response: Response;
    try {
      ({ data: completion, response } = await callOnce(primaryModel, firstTimeout));
    } catch (err) {
      const elapsed = Date.now() - startTime;
      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        `[FreeLLMAPI] POST ${baseURL}/chat/completions FAILED after ${elapsed}ms (timeout=${firstTimeout}, model=${primaryModel}): ${message}`
      );
      const remaining = totalBudget - elapsed;
      if (!canEscalate || !isTransientFreeLlmFailure(err, message) || remaining < 3_000) {
        throw err;
      }
      usedModel = this.defaultFastModel;
      const retryTimeout = Math.min(fastTimeout, remaining);
      console.warn(
        `[FreeLLMAPI] Escalating to fast model "${usedModel}" after ${elapsed}ms (timeout=${retryTimeout}ms)`
      );
      try {
        ({ data: completion, response } = await callOnce(usedModel, retryTimeout));
      } catch (fastErr) {
        console.warn(
          `[FreeLLMAPI] Fast model "${usedModel}" FAILED after ${Date.now() - startTime}ms (timeout=${retryTimeout}): ${fastErr instanceof Error ? fastErr.message : String(fastErr)}`
        );
        throw fastErr;
      }
    }

    const choice = completion.choices?.[0];
    const rawContent = choice?.message?.content || "";
    const latencyMs = Date.now() - startTime;

    // Reasoning models (DeepSeek-R1, Qwen QwQ, ...) prepend chain-of-thought;
    // tampung out-of-band supaya content bersih untuk JSON.parse dan UI.
    const { reasoning, content } = extractReasoning(rawContent);

    const routedVia = response.headers.get("x-routed-via");
    console.info(
      `[FreeLLMAPI] POST ${baseURL}/chat/completions -> ${response.status} routed-via=${routedVia ?? "?"} (model=${usedModel}) reasoning=${reasoning ? `${reasoning.length}chars` : "none"} in ${latencyMs}ms`
    );

    const rawToolCalls = choice?.message?.tool_calls ?? [];
    const toolCalls = rawToolCalls
      .filter(
        (tc): tc is ChatCompletionMessageFunctionToolCall => tc.type === "function"
      )
      .map((tc) => ({
        id: tc.id,
        type: "function" as const,
        function: {
          name: tc.function.name,
          arguments: tc.function.arguments,
        },
      }));

    return {
      content,
      provider: this.provider,
      model: usedModel,
      reasoning: reasoning ?? undefined,
      usage: {
        promptTokens: completion.usage?.prompt_tokens,
        completionTokens: completion.usage?.completion_tokens,
        totalTokens: completion.usage?.total_tokens,
      },
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      finishReason: choice?.finish_reason || "stop",
      latencyMs,
    };
  }
}
