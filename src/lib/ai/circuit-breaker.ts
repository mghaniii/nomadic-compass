/**
 * Nomadic Compass: Circuit Breaker for AI Providers
 * Master Specification v2.5.0 - Section 3.1.4
 * 
 * Prevents cascading timeouts and quota hammering:
 * - 3 consecutive failures -> OPEN (cooldown 60s)
 * - HALF_OPEN probe after cooldown
 * - Resets to CLOSED on first successful probe
 */

import { AiProvider, CircuitBreakerState, CircuitBreakerStatus } from "./types";

export interface CircuitBreakerOptions {
  failureThreshold?: number; // Default: 3
  cooldownMs?: number; // Default: 60_000 (60 seconds)
}

interface ProviderBreakerInternal {
  state: CircuitBreakerState;
  consecutiveFailures: number;
  lastFailureTime?: number;
  nextAllowedAttemptTime?: number;
}

export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly breakers: Map<AiProvider, ProviderBreakerInternal> = new Map();

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 3;
    this.cooldownMs = options.cooldownMs ?? 60_000;
  }

  private getBreaker(provider: AiProvider): ProviderBreakerInternal {
    let breaker = this.breakers.get(provider);
    if (!breaker) {
      breaker = {
        state: "CLOSED",
        consecutiveFailures: 0,
      };
      this.breakers.set(provider, breaker);
    }
    return breaker;
  }

  /**
   * Check if a provider can currently accept requests.
   * If OPEN but cooldown has passed, transitions to HALF_OPEN to allow a probe.
   */
  public canExecute(provider: AiProvider, now = Date.now()): boolean {
    const breaker = this.getBreaker(provider);

    if (breaker.state === "CLOSED") {
      return true;
    }

    if (breaker.state === "OPEN") {
      if (breaker.nextAllowedAttemptTime && now >= breaker.nextAllowedAttemptTime) {
        // Cooldown passed, allow probe in HALF_OPEN state
        breaker.state = "HALF_OPEN";
        return true;
      }
      return false;
    }

    if (breaker.state === "HALF_OPEN") {
      // In half-open, allow trial request
      return true;
    }

    return false;
  }

  /**
   * Record a successful request. Resets consecutive failures and closes breaker.
   */
  public recordSuccess(provider: AiProvider): void {
    const breaker = this.getBreaker(provider);
    breaker.state = "CLOSED";
    breaker.consecutiveFailures = 0;
    breaker.lastFailureTime = undefined;
    breaker.nextAllowedAttemptTime = undefined;
  }

  /**
   * Record a failure. If threshold is reached or if already in HALF_OPEN, trips to OPEN.
   */
  public recordFailure(provider: AiProvider, _error?: unknown, now = Date.now()): void {
    const breaker = this.getBreaker(provider);
    breaker.consecutiveFailures += 1;
    breaker.lastFailureTime = now;

    if (breaker.state === "HALF_OPEN" || breaker.consecutiveFailures >= this.failureThreshold) {
      breaker.state = "OPEN";
      breaker.nextAllowedAttemptTime = now + this.cooldownMs;
    }
  }

  /**
   * Get current status of a provider's circuit breaker
   */
  public getStatus(provider: AiProvider, now = Date.now()): CircuitBreakerStatus {
    const breaker = this.getBreaker(provider);
    // If OPEN and cooldown expired, evaluate as HALF_OPEN
    let currentState = breaker.state;
    if (breaker.state === "OPEN" && breaker.nextAllowedAttemptTime && now >= breaker.nextAllowedAttemptTime) {
      currentState = "HALF_OPEN";
    }

    return {
      state: currentState,
      consecutiveFailures: breaker.consecutiveFailures,
      lastFailureTime: breaker.lastFailureTime,
      nextAllowedAttemptTime: breaker.nextAllowedAttemptTime,
    };
  }

  /**
   * Manually reset one or all circuit breakers
   */
  public reset(provider?: AiProvider): void {
    if (provider) {
      this.breakers.delete(provider);
    } else {
      this.breakers.clear();
    }
  }
}

// Global default singleton instance
export const globalCircuitBreaker = new CircuitBreaker();
