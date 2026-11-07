/**
 * Nomadic Compass: Backward-Compatible AI Router Bridge
 * Master Specification v2.5.0 - Section 3.1
 * 
 * Bridges legacy getAiCompletionWithFallback calls into the new
 * Multi-Provider AI Gateway (Cloudflare A -> Gemini B -> Groq C).
 */

import type {
  ChatCompletionMessageParam,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletion,
} from "openai/resources/chat/completions";
import { aiGateway } from "./ai/gateway";
import { ChatMessage } from "./ai/types";

export interface GetAiCompletionParams {
  messages: ChatCompletionMessageParam[];
  temperature?: number;
  response_format?: ChatCompletionCreateParamsNonStreaming["response_format"];
}

/**
 * Maps OpenAI ChatCompletionMessageParam[] to Nomadic Compass ChatMessage[]
 */
function mapOpenAiMessagesToInternal(messages: ChatCompletionMessageParam[]): ChatMessage[] {
  return messages.map((m) => {
    let content: ChatMessage["content"] = "";
    if (typeof m.content === "string") {
      content = m.content;
    } else if (Array.isArray(m.content)) {
      content = m.content.map((part) => {
        if (part.type === "text") {
          return { type: "text", text: part.text };
        }
        if (part.type === "image_url") {
          return {
            type: "image_url",
            image_url: {
              url: part.image_url.url,
              detail: part.image_url.detail,
            },
          };
        }
        return { type: "text", text: "" };
      });
    }

    return {
      role: m.role as "system" | "user" | "assistant" | "tool",
      content,
      name: "name" in m ? (m.name as string) : undefined,
    };
  });
}

/**
 * Legacy API facade backed by the new Multi-Provider AI Gateway
 */
export async function getAiCompletionWithFallback({
  messages,
  temperature = 0.4,
  response_format = { type: "json_object" },
}: GetAiCompletionParams): Promise<ChatCompletion> {
  const internalMessages = mapOpenAiMessagesToInternal(messages);
  const isJsonObject =
    (response_format as { type?: string } | undefined)?.type === "json_object";

  const response = await aiGateway.chat({
    messages: internalMessages,
    temperature,
    responseFormat: isJsonObject ? { type: "json_object" } : { type: "text" },
    requiredCapability: "text",
    throwOnError: true, // Legacy expectation was throwing on total failure
  });

  const nowSeconds = Math.floor(Date.now() / 1000);

  return {
    id: `chatcmpl-${nowSeconds}-${Math.random().toString(36).slice(2, 8)}`,
    object: "chat.completion",
    created: nowSeconds,
    model: response.model,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: response.content,
          refusal: null,
        },
        logprobs: null,
        finish_reason: (response.finishReason as "stop" | "length" | "tool_calls" | "content_filter") || "stop",
      },
    ],
    usage: {
      prompt_tokens: response.usage?.promptTokens || 0,
      completion_tokens: response.usage?.completionTokens || 0,
      total_tokens: response.usage?.totalTokens || 0,
    },
  };
}

export { aiGateway } from "./ai/gateway";
export * from "./ai/types";