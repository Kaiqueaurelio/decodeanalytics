import { describe, expect, it } from "vitest";
import {
  CONSENT_VERSION,
  hasAnalyticsConsent,
  readCookieConsent,
  saveCookieConsent,
} from "./consent";

describe("cookie consent", () => {
  it("returns null when no consent is stored (SSR-safe)", () => {
    expect(readCookieConsent()).toBeNull();
    expect(hasAnalyticsConsent()).toBe(false);
  });

  it("returns a well-formed consent record from saveCookieConsent", () => {
    const record = saveCookieConsent({
      analytics: true,
      marketing: false,
      source: "preferences",
    });
    expect(record.version).toBe(CONSENT_VERSION);
    expect(record.essential).toBe(true);
    expect(record.analytics).toBe(true);
    expect(record.marketing).toBe(false);
    expect(record.source).toBe("preferences");
    expect(Number.isNaN(Date.parse(record.updatedAt))).toBe(false);
  });
});
