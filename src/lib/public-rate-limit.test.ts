import { describe, expect, it } from "vitest";
import { consumePublicRateLimit } from "./public-rate-limit";

describe("consumePublicRateLimit", () => {
  it("permite visitante legítimo e bloqueia excesso do mesmo IP", () => {
    const key = `test-${Date.now()}`;
    for (let i = 0; i < 20; i++) expect(consumePublicRateLimit(key, 1_000_000)).toBe(true);
    expect(consumePublicRateLimit(key, 1_000_000)).toBe(false);
    // Depois da janela, libera de novo.
    expect(consumePublicRateLimit(key, 1_000_000 + 61_000)).toBe(true);
  });
});
