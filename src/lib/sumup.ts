// Integração SumUp — lógica pura (sem chave, sem rede).
// A chave SUMUP_API_KEY vive só no servidor (rota /api/billing na Vercel).
// Aqui ficam apenas regras testáveis: status pago, referência, mínimo,
// webhook e parsing da resposta da cobrança.

export const SUMUP_NOT_CONFIGURED = "SUMUP_NOT_CONFIGURED";

/** A SumUp não aceita pagamento abaixo de 1 unidade da moeda (R$ 1,00). */
export const SUMUP_MIN_AMOUNT = 1;

export const SUMUP_SETUP_STEPS = [
  "Na Vercel, abra o projeto do site → Settings → Environment Variables.",
  "Adicione SUMUP_API_KEY com a chave secreta da sua conta SumUp (nunca cole a chave no chat nem no site).",
  "Adicione também BILLING_WEBHOOK_SECRET (segredo da baixa automática) e faça um novo deploy para valer.",
  "Volte aqui e toque em Cobrar via SumUp de novo.",
] as const;

/** Só pago confirmado baixa a conta: PAID (checkout) ou SUCCESSFUL (transação). */
export function isSumUpPaid(status: unknown): boolean {
  if (typeof status !== "string") return false;
  const s = status.trim().toUpperCase();
  return s === "PAID" || s === "SUCCESSFUL";
}

function randomAttemptSuffix(): string {
  const bytes = new Uint8Array(4);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Referência única por tentativa: decode:<receivable_id>:<8 hex>.
 * A SumUp rejeita checkout_reference repetida, então cobrar de novo a mesma
 * conta precisa gerar referência nova — sem perder o vínculo com o recebível.
 */
export function sumUpReference(receivableId: string, attempt?: string): string {
  const suffix =
    attempt && /^[0-9a-f]{8}$/i.test(attempt) ? attempt.toLowerCase() : randomAttemptSuffix();
  return `decode:${receivableId}:${suffix}`;
}

export function receivableIdFromReference(reference: unknown): string | null {
  if (typeof reference !== "string") return null;
  // Aceita o formato novo (com sufixo da tentativa) e o antigo (sem sufixo),
  // para checkouts criados antes desta mudança ainda baixarem pelo webhook.
  const m = reference.trim().match(/^decode:([0-9a-fA-F-]{36})(?::[0-9a-fA-F]{8})?$/);
  return m ? m[1] : null;
}

export function validChargeAmount(amount: unknown): number | null {
  const n = typeof amount === "string" ? Number(amount.replace(",", ".")) : Number(amount);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n * 100) / 100;
  if (rounded < SUMUP_MIN_AMOUNT) return null;
  return rounded;
}

export type SumUpWebhook = { checkoutId: string; eventType: string };

/** Webhook inválido é rejeitado: precisa de id do checkout e tipo do evento. */
export function parseSumUpWebhook(payload: unknown): SumUpWebhook | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const id = typeof p.id === "string" ? p.id.trim() : "";
  const eventType = typeof p.event_type === "string" ? p.event_type.trim() : "";
  if (!id || !eventType) return null;
  return { checkoutId: id, eventType };
}

/** Pix e cartão são checkouts separados na SumUp (payment_type "pix"). */
export type SumUpMethod = "pix" | "card";

export function parseSumUpMethod(value: unknown): SumUpMethod {
  return value === "card" ? "card" : "pix";
}

export function buildCheckoutPayload(input: {
  method?: SumUpMethod;
  receivableId: string;
  amount: number;
  merchantCode: string;
  description?: string;
  attempt?: string;
  /** Webhook da SumUp (POST de mudança de status) — NÃO é a URL do navegador. */
  returnUrl?: string;
  /** Para onde o pagador volta depois do pagamento/3DS. */
  redirectUrl?: string;
}) {
  return {
    checkout_reference: sumUpReference(input.receivableId, input.attempt),
    amount: input.amount,
    currency: "BRL",
    merchant_code: input.merchantCode,
    description: input.description?.trim() || "Cobrança Decode Analytics",
    hosted_checkout: { enabled: true },
    ...(input.method === "pix" ? { payment_type: "pix" } : {}),
    ...(input.returnUrl ? { return_url: input.returnUrl } : {}),
    ...(input.redirectUrl ? { redirect_url: input.redirectUrl } : {}),
  };
}

export type EdgeFunctionPayload = {
  code?: string;
  error?: string;
  upstream_status?: number;
  paymentUrl?: string;
  checkoutId?: string;
  status?: string;
  paid?: boolean;
  settled?: boolean;
};

/**
 * O supabase-js devolve `data: null` quando a Edge Function responde erro;
 * o corpo JSON (com `code`) fica em `error.context`. Sem ler daqui, todo
 * erro vira genérico e o SUMUP_NOT_CONFIGURED nunca aparece na tela.
 */
export async function edgeFunctionPayload(
  data: unknown,
  error: unknown,
): Promise<EdgeFunctionPayload> {
  if (data && typeof data === "object") return data as EdgeFunctionPayload;
  const context = (error as { context?: unknown } | null)?.context;
  if (context && typeof context === "object") {
    const response = context as { clone?: () => unknown; json?: () => Promise<unknown> };
    try {
      const readable =
        typeof response.clone === "function"
          ? (response.clone() as { json?: () => Promise<unknown> })
          : response;
      const body = await readable.json?.();
      if (body && typeof body === "object") return body as EdgeFunctionPayload;
    } catch {
      // Corpo não-JSON: segue para o erro genérico do chamador.
    }
  }
  return {};
}

/**
 * Chama a rota de cobrança na Vercel (/api/billing/*) com o access_token da
 * sessão Supabase. O corpo JSON volta sempre como payload — inclusive em
 * erro HTTP, para o `code` (ex.: SUMUP_NOT_CONFIGURED) chegar na tela em
 * vez de virar erro genérico. Rede fora do ar = payload vazio + ok false.
 */
export async function fetchBillingCharge(
  path: string,
  body: Record<string, unknown>,
  accessToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; payload: EdgeFunctionPayload }> {
  try {
    const res = await fetchFn(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as EdgeFunctionPayload;
    return { ok: res.ok, payload: payload && typeof payload === "object" ? payload : {} };
  } catch {
    return { ok: false, payload: {} };
  }
}

/** Mensagem de erro com o código, para saber o que a SumUp recusou. */
export function describeEdgeError(payload: EdgeFunctionPayload, fallback: string): string {
  const base = payload.error?.trim() || fallback;
  const details = [
    payload.code ? `código: ${payload.code}` : "",
    payload.upstream_status ? `provedor HTTP ${payload.upstream_status}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return details ? `${base} (${details})` : base;
}
