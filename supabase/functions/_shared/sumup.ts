// SumUp server-side helpers. SUMUP_API_KEY exists only as an Edge Function
// secret — never in the frontend or the repo.
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

/** A SumUp não aceita pagamento abaixo de 1 unidade da moeda (R$ 1,00). */
export const SUMUP_MIN_AMOUNT = 1;

export function isPaid(status: unknown): boolean {
  if (typeof status !== "string") return false;
  const s = status.trim().toUpperCase();
  return s === "PAID" || s === "SUCCESSFUL";
}

/**
 * Referência única por tentativa: decode:<receivable_id>:<8 hex>.
 * Repetir a mesma checkout_reference faz a SumUp recusar a segunda cobrança
 * da mesma conta; o sufixo mantém o vínculo e libera tentar de novo.
 */
export function sumUpReference(receivableId: string): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const suffix = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `decode:${receivableId}:${suffix}`;
}

export function receivableIdFromReference(reference: unknown): string | null {
  if (typeof reference !== "string") return null;
  // Novo formato com sufixo da tentativa + antigo sem sufixo (checkouts em voo).
  const m = reference.trim().match(/^decode:([0-9a-fA-F-]{36})(?::[0-9a-fA-F]{8})?$/);
  return m ? m[1] : null;
}

export async function sumupFetch(path: string, apiKey: string, init?: RequestInit) {
  return fetch(`https://api.sumup.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

/**
 * Extrai só o código de erro da SumUp, sanitizado. O corpo upstream inteiro
 * nunca vai para o cliente nem para o log (pode trazer dado da conta);
 * code + upstream_status bastam para diagnosticar.
 */
export function sanitizedUpstreamCode(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const errors = b.errors as Record<string, unknown> | undefined;
  const candidates = [b.error_code, b.code, errors?.type, b.error];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate.trim())) {
      return candidate.trim();
    }
  }
  return null;
}

export type UpstreamFailure = { code: string; upstream_status: number };

/** Loga e devolve a falha upstream só com code/status sanitizados. */
export function upstreamFailure(where: string, status: number, body: unknown): UpstreamFailure {
  const failure: UpstreamFailure = {
    code: sanitizedUpstreamCode(body) ?? "SUMUP_UPSTREAM_ERROR",
    upstream_status: status,
  };
  console.error(`[sumup] ${where} upstream_status=${failure.upstream_status} code=${failure.code}`);
  return failure;
}

export type CheckoutFetchResult =
  | { ok: true; checkout: Record<string, unknown> }
  | { ok: false; failure: UpstreamFailure };

/** Verify a checkout directly with SumUp (never trust webhook payloads). */
export async function fetchCheckout(
  checkoutId: string,
  apiKey: string,
): Promise<CheckoutFetchResult> {
  let res: Response;
  try {
    res = await sumupFetch(`/v0.1/checkouts/${encodeURIComponent(checkoutId)}`, apiKey);
  } catch {
    return { ok: false, failure: upstreamFailure("fetch-checkout network", 0, null) };
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !body) {
    return { ok: false, failure: upstreamFailure("fetch-checkout", res.status, body) };
  }
  return { ok: true, checkout: body };
}
