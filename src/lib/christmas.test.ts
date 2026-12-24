import { describe, expect, it } from "vitest";
import { christmasActive, christmasDayKey, shouldShowChristmasPopup } from "./christmas";
describe("modo Natal", () => {
  it("liga na temporada e desliga depois do dia 26", () => {
    expect(christmasActive(true, new Date(2026, 11, 24))).toBe(true);
    expect(christmasActive(true, new Date(2026, 11, 27))).toBe(false);
    expect(christmasActive(false, new Date(2026, 11, 24))).toBe(false);
  });
  it("pop-up no máximo 1x por dia", () => {
    expect(shouldShowChristmasPopup(null, "2026-12-24")).toBe(true);
    expect(shouldShowChristmasPopup("2026-12-24", "2026-12-24")).toBe(false);
    expect(shouldShowChristmasPopup("2026-12-24", "2026-12-25")).toBe(true);
    expect(christmasDayKey(new Date("2026-12-24T12:00:00Z"))).toBe("2026-12-24");
  });
});
