import { describe, it, expect, beforeEach } from "vitest";
import { CircuitBreaker } from "./circuit-breaker";

describe("CircuitBreaker (AI Provider Protection)", () => {
  let breaker: CircuitBreaker;

  beforeEach(() => {
    breaker = new CircuitBreaker({
      failureThreshold: 3,
      cooldownMs: 1000, // 1s for testing
    });
  });

  it("initializes in CLOSED state and allows execution", () => {
    expect(breaker.canExecute("cloudflare")).toBe(true);
    expect(breaker.getStatus("cloudflare").state).toBe("CLOSED");
    expect(breaker.getStatus("cloudflare").consecutiveFailures).toBe(0);
  });

  it("remains CLOSED upon successes", () => {
    breaker.recordSuccess("cloudflare");
    breaker.recordSuccess("cloudflare");
    expect(breaker.canExecute("cloudflare")).toBe(true);
    expect(breaker.getStatus("cloudflare").state).toBe("CLOSED");
  });

  it("transitions to OPEN after 3 consecutive failures", () => {
    const t0 = 10_000;
    breaker.recordFailure("gemini", new Error("Rate limited"), t0);
    expect(breaker.getStatus("gemini", t0).consecutiveFailures).toBe(1);
    expect(breaker.canExecute("gemini", t0)).toBe(true);

    breaker.recordFailure("gemini", new Error("Rate limited"), t0 + 10);
    expect(breaker.getStatus("gemini", t0 + 10).consecutiveFailures).toBe(2);
    expect(breaker.canExecute("gemini", t0 + 10)).toBe(true);

    breaker.recordFailure("gemini", new Error("Rate limited"), t0 + 20);
    expect(breaker.getStatus("gemini", t0 + 20).state).toBe("OPEN");
    expect(breaker.canExecute("gemini", t0 + 20)).toBe(false);
  });

  it("blocks execution while in cooldown period", () => {
    const t0 = 10_000;
    breaker.recordFailure("groq", new Error("Fail 1"), t0);
    breaker.recordFailure("groq", new Error("Fail 2"), t0);
    breaker.recordFailure("groq", new Error("Fail 3"), t0);

    // After 500ms (cooldown is 1000ms), still OPEN
    expect(breaker.canExecute("groq", t0 + 500)).toBe(false);
    expect(breaker.getStatus("groq", t0 + 500).state).toBe("OPEN");
  });

  it("enters HALF_OPEN and allows trial probe when cooldown expires", () => {
    const t0 = 10_000;
    breaker.recordFailure("groq", new Error("Fail 1"), t0);
    breaker.recordFailure("groq", new Error("Fail 2"), t0);
    breaker.recordFailure("groq", new Error("Fail 3"), t0);

    // After 1001ms, cooldown expired
    expect(breaker.canExecute("groq", t0 + 1001)).toBe(true);
    expect(breaker.getStatus("groq", t0 + 1001).state).toBe("HALF_OPEN");
  });

  it("resets to CLOSED when probe in HALF_OPEN succeeds", () => {
    const t0 = 10_000;
    breaker.recordFailure("cloudflare", new Error("Fail 1"), t0);
    breaker.recordFailure("cloudflare", new Error("Fail 2"), t0);
    breaker.recordFailure("cloudflare", new Error("Fail 3"), t0);

    // Trigger half-open probe
    expect(breaker.canExecute("cloudflare", t0 + 1001)).toBe(true);

    // Successful response
    breaker.recordSuccess("cloudflare");
    expect(breaker.getStatus("cloudflare", t0 + 1002).state).toBe("CLOSED");
    expect(breaker.getStatus("cloudflare", t0 + 1002).consecutiveFailures).toBe(0);
  });

  it("immediately re-opens if probe in HALF_OPEN fails", () => {
    const t0 = 10_000;
    breaker.recordFailure("gemini", new Error("Fail 1"), t0);
    breaker.recordFailure("gemini", new Error("Fail 2"), t0);
    breaker.recordFailure("gemini", new Error("Fail 3"), t0);

    // Probe attempt
    expect(breaker.canExecute("gemini", t0 + 1001)).toBe(true);

    // Probe fails
    breaker.recordFailure("gemini", new Error("Probe failed"), t0 + 1002);
    expect(breaker.getStatus("gemini", t0 + 1002).state).toBe("OPEN");
    expect(breaker.canExecute("gemini", t0 + 1002)).toBe(false);
  });

  it("isolates state across different providers", () => {
    const t0 = 10_000;
    breaker.recordFailure("cloudflare", new Error("Err"), t0);
    breaker.recordFailure("cloudflare", new Error("Err"), t0);
    breaker.recordFailure("cloudflare", new Error("Err"), t0);

    expect(breaker.canExecute("cloudflare", t0)).toBe(false);
    expect(breaker.canExecute("gemini", t0)).toBe(true);
    expect(breaker.canExecute("groq", t0)).toBe(true);
  });

  it("resets breaker on reset()", () => {
    const t0 = 10_000;
    breaker.recordFailure("cloudflare", new Error("Err"), t0);
    breaker.recordFailure("cloudflare", new Error("Err"), t0);
    breaker.recordFailure("cloudflare", new Error("Err"), t0);

    expect(breaker.canExecute("cloudflare", t0)).toBe(false);
    breaker.reset("cloudflare");
    expect(breaker.canExecute("cloudflare", t0)).toBe(true);
  });
});
