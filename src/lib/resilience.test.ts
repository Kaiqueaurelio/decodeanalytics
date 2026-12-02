import { describe, expect, it } from "vitest";
import {
  CircuitBreaker,
  CircuitOpenError,
  TimeoutError,
  withRetry,
  withTimeout,
} from "./resilience";

describe("resilience utilities", () => {
  it("resolves withTimeout when promise finishes before deadline", async () => {
    const result = await withTimeout(Promise.resolve("ok"), 200, "fast");
    expect(result).toBe("ok");
  });

  it("rejects with TimeoutError when promise exceeds deadline", async () => {
    const slow = new Promise((resolve) => setTimeout(() => resolve("late"), 100));
    await expect(withTimeout(slow, 15, "slow-op")).rejects.toBeInstanceOf(TimeoutError);
  });

  it("retries transient failures and succeeds", async () => {
    let attempts = 0;
    const result = await withRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) throw new Error("transient");
        return "recovered";
      },
      { retries: 3, baseDelayMs: 5, maxDelayMs: 20 },
    );
    expect(result).toBe("recovered");
    expect(attempts).toBe(3);
  });

  it("opens CircuitBreaker after threshold failures", async () => {
    const breaker = new CircuitBreaker("test-svc", 2, 5000);
    await expect(
      breaker.execute(async () => {
        throw new Error("fail-1");
      }),
    ).rejects.toThrow("fail-1");

    await expect(
      breaker.execute(async () => {
        throw new Error("fail-2");
      }),
    ).rejects.toThrow("fail-2");

    expect(breaker.state).toBe("open");
    await expect(breaker.execute(async () => "ok")).rejects.toBeInstanceOf(CircuitOpenError);
  });
});
