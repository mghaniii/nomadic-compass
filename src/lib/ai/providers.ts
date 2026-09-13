/**
 * Nomadic Compass: Multi-Provider Adapters (A: Cloudflare, B: Gemini, C: Groq)
 * Master Specification v2.5.0 - Section 3.1.2 & 3.1.3
 * 
 * Lazy-loaded clients with no top-level side effects.
 */

import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
} from "openai/resources/chat/completions";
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
    process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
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

    const completion = await client.chat.completions.create({
      model: this.defaultTextModel,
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
      model: this.defaultTextModel,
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
