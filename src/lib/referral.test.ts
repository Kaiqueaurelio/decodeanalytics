import { describe, expect, it } from "vitest";
import { referralShareUrl, sanitizeReferral, withReferral } from "./referral";

describe("referral", () => {
  it("sanitiza o código de indicação", () => {
    expect(sanitizeReferral("  maria.silva  ")).toBe("maria.silva");
    expect(sanitizeReferral("<script>alert(1)</script>")).toBe("scriptalert1script");
    expect(sanitizeReferral("a")).toBeNull();
    expect(sanitizeReferral(null)).toBeNull();
    expect(sanitizeReferral("x".repeat(80))).toHaveLength(40);
  });

  it("anexa a indicação uma única vez", () => {
    expect(withReferral("Olá!", "maria")).toBe("Olá! (indicação: maria)");
    expect(withReferral("Olá! (indicação: maria)", "maria")).toBe("Olá! (indicação: maria)");
    expect(withReferral("Olá!", null)).toBe("Olá!");
  });

  it("monta o link de compartilhamento", () => {
    expect(referralShareUrl("https://decodeanalyticsdev.vercel.app")).toBe(
      "https://decodeanalyticsdev.vercel.app/?ref=site",
    );
  });
});
