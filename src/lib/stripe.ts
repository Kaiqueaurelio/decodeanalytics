// Integração Stripe — lógica pura (sem chave, sem rede).
// STRIPE_SECRET_KEY e STRIPE_WEBHOOK_SECRET vivem só no servidor
// (rotas /api/billing na Vercel). Aqui ficam apenas regras testáveis.

export const STRIPE_NOT_CONFIGURED = "STRIPE_NOT_CONFIGURED";

export const STRIPE_SETUP_STEPS = [
  "Crie/ative sua conta em stripe.com/br e ative Pix e cartão em Configurações → Pagamentos.",
  "Na Vercel, abra o projeto do site → Settings → Environment Variables.",
  "Adicione STRIPE_SECRET_KEY com a chave secreta da Stripe (nunca cole a chave no chat nem no site).",
  "Na Stripe, em Desenvolvedores → Webhooks, crie um endpoint para https://decodeanalyticsdev.vercel.app/api/billing/stripe-webhook (eventos checkout.session.completed e checkout.session.async_payment_succeeded) e salve o segredo dele como STRIPE_WEBHOOK_SECRET nas variáveis da Vercel.",
  "Adicione também BILLING_WEBHOOK_SECRET (segredo da baixa automática), faça um novo deploy na Vercel e volte aqui para tocar em Cobrar via Stripe de novo.",
] as const;

/** Só pago confirmado baixa a conta: payment_status "paid" na sessão. */
export function isStripePaid(session: unknown): boolean {
  if (!session || typeof session !== "object") return false;
  const s = session as Record<string, unknown>;
  return s.payment_status === "paid";
}

export function isValidReceivableId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
      value.trim(),
    )
  );
}

/** Valor em reais → centavos inteiros para a Stripe; inválido vira null. */
export function amountToCents(amount: unknown): number | null {
  const n = typeof amount === "string" ? Number(amount.replace(",", ".")) : Number(amount);
  if (!Number.isFinite(n) || n <= 0) return null;
  const cents = Math.round(n * 100);
  return cents > 0 ? cents : null;
}

export type StripeWebhookEvent = {
  type: string;
  sessionId: string;
  receivableId: string | null;
  paid: boolean;
};

/** Extrai o essencial do evento; tipo/id ausentes = webhook inválido. */
export function parseStripeWebhookEvent(payload: unknown): StripeWebhookEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const type = typeof p.type === "string" ? p.type.trim() : "";
  const data = p.data as Record<string, unknown> | undefined;
  const obj = data?.object as Record<string, unknown> | undefined;
  const sessionId = typeof obj?.id === "string" ? obj.id.trim() : "";
  if (!type || !sessionId) return null;
  const metadata = obj?.metadata as Record<string, unknown> | undefined;
  const receivableId = isValidReceivableId(metadata?.receivable_id)
    ? (metadata.receivable_id as string)
    : isValidReceivableId(obj?.client_reference_id)
      ? (obj.client_reference_id as string)
      : null;
  return { type, sessionId, receivableId, paid: isStripePaid(obj) };
}

export const STRIPE_SETTLE_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
] as const;

export function isStripeSettleEvent(type: string): boolean {
  return (STRIPE_SETTLE_EVENTS as readonly string[]).includes(type);
}
