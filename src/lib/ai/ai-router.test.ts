import { describe, it, expect, vi } from "vitest";
import { getAiCompletionWithFallback } from "../ai-router";
import { aiGateway } from "./gateway";

describe("ai-router backward compatibility", () => {
  it("delegates getAiCompletionWithFallback to aiGateway and returns ChatCompletion format", async () => {
    vi.spyOn(aiGateway, "chat").mockResolvedValueOnce({
      content: '{"response":"Halo dunia"}',
      provider: "cloudflare",
      model: "@cf/zai-org/glm-4.7-flash",
      usage: {
        promptTokens: 10,
        completionTokens: 20,
        totalTokens: 30,
      },
      latencyMs: 45,
    });

    const result = await getAiCompletionWithFallback({
      messages: [{ role: "user", content: "Halo" }],
      temperature: 0.2,
      response_format: { type: "json_object" },
    });

    expect(result.object).toBe("chat.completion");
    expect(result.model).toBe("@cf/zai-org/glm-4.7-flash");
    expect(result.choices[0].message.content).toBe('{"response":"Halo dunia"}');
    expect(result.usage?.total_tokens).toBe(30);
  });
});
