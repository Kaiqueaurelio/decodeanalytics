export type CookieConsentPreferences = {
  version: string;
  essential: true;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
  source: "banner" | "preferences";
};

export const CONSENT_STORAGE_KEY = "decode_cookie_consent_v1";
export const CONSENT_VERSION = "2026-12-01";
const CONSENT_EVENT = "decode:consent-updated";

export function readCookieConsent(): CookieConsentPreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentPreferences>;
    if (
      typeof parsed.analytics !== "boolean" ||
      typeof parsed.marketing !== "boolean" ||
      typeof parsed.updatedAt !== "string"
    ) {
      return null;
    }
    return {
      version: typeof parsed.version === "string" ? parsed.version : CONSENT_VERSION,
      essential: true,
      analytics: parsed.analytics,
      marketing: parsed.marketing,
      updatedAt: parsed.updatedAt,
      source: parsed.source === "preferences" ? "preferences" : "banner",
    };
  } catch {
    return null;
  }
}

export function saveCookieConsent(
  prefs: Pick<CookieConsentPreferences, "analytics" | "marketing" | "source">,
): CookieConsentPreferences {
  const record: CookieConsentPreferences = {
    version: CONSENT_VERSION,
    essential: true,
    analytics: Boolean(prefs.analytics),
    marketing: Boolean(prefs.marketing),
    updatedAt: new Date().toISOString(),
    source: prefs.source,
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
      window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: record }));
    } catch {
      // Storage may be unavailable in private/restricted browsing modes.
    }
  }

  return record;
}

export function hasAnalyticsConsent(): boolean {
  return readCookieConsent()?.analytics === true;
}

export function hasMarketingConsent(): boolean {
  return readCookieConsent()?.marketing === true;
}

export function subscribeConsentChanges(
  listener: (prefs: CookieConsentPreferences | null) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<CookieConsentPreferences | null>;
    listener(custom.detail ?? readCookieConsent());
  };
  window.addEventListener(CONSENT_EVENT, handler);
  return () => window.removeEventListener(CONSENT_EVENT, handler);
}
