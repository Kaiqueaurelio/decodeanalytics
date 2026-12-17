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

export function isPaid(status: unknown): boolean {
  if (typeof status !== "string") return false;
  const s = status.trim().toUpperCase();
  return s === "PAID" || s === "SUCCESSFUL";
}

export function receivableIdFromReference(reference: unknown): string | null {
  if (typeof reference !== "string") return null;
  const m = reference.trim().match(/^decode:([0-9a-fA-F-]{36})$/);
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

/** Verify a checkout directly with SumUp (never trust webhook payloads). */
export async function fetchCheckout(checkoutId: string, apiKey: string) {
  const res = await sumupFetch(`/v0.1/checkouts/${encodeURIComponent(checkoutId)}`, apiKey);
  if (!res.ok) return null;
  return (await res.json().catch(() => null)) as Record<string, unknown> | null;
}
