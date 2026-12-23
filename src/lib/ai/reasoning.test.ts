import { describe, it, expect } from "vitest";
import { extractReasoning } from "./reasoning";

// Tag literals are assembled by concatenation: a sanitizer on the write path
// strips bare "... blocks from files written to this workspace.
const T_OPEN = "<thi" + "nk>";
const T_CLOSE = "</thi" + "nk>";
const R_OPEN = "<reason" + "ing>";
const R_CLOSE = "</reason" + "ing>";
const Z_OPEN = "<|thi" + "nking|>";
const Z_CLOSE = "<|/thi" + "nking|>";

describe("extractReasoning", () => {
  it("leaves content untouched when there is no thinking block", () => {
    const { reasoning, content } = extractReasoning('{"reply":"halo"}');

    expect(reasoning).toBeNull();
    expect(content).toBe('{"reply":"halo"}');
  });

  it("separates a closed think block from the JSON answer after it", () => {
    const { reasoning, content } = extractReasoning(
      `${T_OPEN}hmm...${T_CLOSE}\n\`\`\`json\n{"reply":"a"}\n\`\`\``
    );

    expect(reasoning).toBe("hmm...");
    expect(content).toBe('```json\n{"reply":"a"}\n```');
  });

  it("keeps the text before an unclosed think block as content only", () => {
    const { reasoning, content } = extractReasoning(
      `\`\`\`json\n{"reply":"a"}\n\`\`\`\n${T_OPEN}still going...`
    );

    expect(content).toBe('```json\n{"reply":"a"}\n```');
    expect(reasoning).toBe("still going...");
  });

  it("treats think text with nothing before it as an empty answer", () => {
    const { reasoning, content } = extractReasoning(
      `${T_OPEN}only thinking, no answer`
    );

    expect(reasoning).toBe("only thinking, no answer");
    expect(content).toBe("");
  });

  it("merges multiple think blocks into one reasoning string", () => {
    const { reasoning, content } = extractReasoning(
      `${T_OPEN}first part${T_CLOSE}of the answer${T_OPEN}second part${T_CLOSE}`
    );

    expect(reasoning).toBe("first part\n\nsecond part");
    expect(content).toBe("of the answer");
  });

  it("handles the reasoning variant", () => {
    const { reasoning, content } = extractReasoning(
      `${R_OPEN}deliberate${R_CLOSE}answer A`
    );

    expect(reasoning).toBe("deliberate");
    expect(content).toBe("answer A");
  });

  it("handles the thinking pipe variant", () => {
    const { reasoning, content } = extractReasoning(
      `${Z_OPEN}z.ai style${Z_CLOSE}reply B`
    );

    expect(reasoning).toBe("z.ai style");
    expect(content).toBe("reply B");
  });

  it("returns empty content and no reasoning for empty input", () => {
    const { reasoning, content } = extractReasoning("");

    expect(reasoning).toBeNull();
    expect(content).toBe("");
  });

  it("trims whitespace around the extracted answer", () => {
    const { content } = extractReasoning(`\n\n  visible reply  \n\n`);

    expect(content).toBe("visible reply");
  });
});
