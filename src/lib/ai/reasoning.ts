/**
 * Out-of-band extraction for the "thinking" blocks reasoning models emit
 * inline before the real answer — the "penampung thinking".
 *
 * DeepSeek-R1 style `<think>`, `<reasoning>`, and Zai `<|thinking|>` variants
 * are pulled out into `reasoning` so `content` stays clean: downstream
 * JSON.parse sites and user-facing replies never see raw chain-of-thought.
 */

export interface ReasoningExtraction {
  reasoning: string | null;
  content: string;
}

const THINK_OPEN_RE = /<(think|reasoning)\s*>|<\|thinking\|>/i;

function closeRegexFor(tag: string | undefined): RegExp {
  const name = tag && tag !== "|thinking|" ? tag : "thinking";
  return new RegExp(`</${name}\\s*>|<\\|/thinking\\|>`, "i");
}

export function extractReasoning(raw: string): ReasoningExtraction {
  if (!raw) return { reasoning: null, content: raw };

  const thinking: string[] = [];
  let remaining = raw;

  for (;;) {
    const open = THINK_OPEN_RE.exec(remaining);
    if (!open) break;

    const before = remaining.slice(0, open.index);
    const inner = remaining.slice(open.index + open[0].length);
    const close = closeRegexFor(open[1]).exec(inner);

    if (!close) {
      // Reasoning ran to the end of the message: there is no answer after it.
      thinking.push(inner.trim());
      remaining = before;
      break;
    }

    thinking.push(inner.slice(0, close.index).trim());
    remaining = before + inner.slice(close.index + close[0].length);
  }

  const content = remaining.trim();
  const reasoning = thinking.length > 0 ? thinking.join("\n\n") : null;

  return { reasoning, content };
}
