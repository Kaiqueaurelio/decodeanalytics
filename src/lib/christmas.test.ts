import { describe, expect, it } from "vitest";
import { christmasActive } from "./christmas";
describe("modo Natal", () => {
  it("liga na temporada e desliga depois do dia 26", () => {
    expect(christmasActive(true, new Date(2026, 11, 24))).toBe(true);
    expect(christmasActive(true, new Date(2026, 11, 27))).toBe(false);
    expect(christmasActive(false, new Date(2026, 11, 24))).toBe(false);
  });
});
