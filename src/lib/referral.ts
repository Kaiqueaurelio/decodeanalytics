/**
 * Indicação (reel @ovinifontes): captura `?ref=` da URL, guarda no aparelho
 * e anexa ao atendimento no WhatsApp. Sem promessa de recompensa — o
 * benefício, se houver, é decisão comercial do dono.
 */
export const REFERRAL_STORAGE_KEY = "decode:ref";

export function sanitizeReferral(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s._-]/gu, "")
    .trim()
    .slice(0, 40);
  return clean.length >= 2 ? clean : null;
}

export function captureReferralFromUrl(search: string): string | null {
  try {
    const ref = sanitizeReferral(new URLSearchParams(search).get("ref"));
    if (ref && typeof localStorage !== "undefined") {
      localStorage.setItem(REFERRAL_STORAGE_KEY, ref);
    }
    return ref;
  } catch {
    return null;
  }
}

export function storedReferral(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return sanitizeReferral(localStorage.getItem(REFERRAL_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Anexa a origem da indicação à mensagem, sem duplicar se já estiver lá. */
export function withReferral(message: string, ref: string | null): string {
  if (!ref || message.includes(`indicação: ${ref}`)) return message;
  return `${message} (indicação: ${ref})`;
}

export function referralShareUrl(origin: string, ref = "site"): string {
  const url = new URL("/", origin);
  url.searchParams.set("ref", ref);
  return url.toString();
}
