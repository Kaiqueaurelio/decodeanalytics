// Integração SumUp — lógica pura (sem chave, sem rede).
// A chave SUMUP_API_KEY vive só no servidor (Edge Function). Aqui ficam
// apenas regras testáveis: status pago, referência e validação de webhook.

export const SUMUP_NOT_CONFIGURED = "SUMUP_NOT_CONFIGURED";

export const SUMUP_SETUP_STEPS = [
  "No Supabase, abra Edge Functions → Secrets.",
  "Adicione o segredo SUMUP_API_KEY com a chave da sua conta SumUp (nunca cole a chave no chat nem no site).",
  "Publique as funções sumup-checkout e sumup-webhook (supabase functions deploy).",
  "Volte aqui e toque em Cobrar via SumUp de novo.",
] as const;

/** Só pago confirmado baixa a conta: PAID (checkout) ou SUCCESSFUL (transação). */
export function isSumUpPaid(status: unknown): boolean {
  if (typeof status !== "string") return false;
  const s = status.trim().toUpperCase();
  return s === "PAID" || s === "SUCCESSFUL";
}

export function sumUpReference(receivableId: string): string {
  return `decode:${receivableId}`;
}

export function receivableIdFromReference(reference: unknown): string | null {
  if (typeof reference !== "string") return null;
  const m = reference.trim().match(/^decode:([0-9a-fA-F-]{36})$/);
  return m ? m[1] : null;
}

export function validChargeAmount(amount: unknown): number | null {
  const n = typeof amount === "string" ? Number(amount.replace(",", ".")) : Number(amount);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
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

export function buildCheckoutPayload(input: {
  receivableId: string;
  amount: number;
  merchantCode: string;
  description?: string;
}) {
  return {
    checkout_reference: sumUpReference(input.receivableId),
    amount: input.amount,
    currency: "BRL",
    merchant_code: input.merchantCode,
    description: input.description?.trim() || "Cobrança Decode Analytics",
  };
}
