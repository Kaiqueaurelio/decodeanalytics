import { createFileRoute } from "@tanstack/react-router";
import {
  billingJson,
  expectedAmountCentsAsWebhook,
  fetchStripeSession,
  paidAmountMatches,
  settleAsWebhook,
  stripeFetch,
  stripePaidCents,
  unsettleAsWebhook,
  verifyStripeSignature,
} from "@/lib/billing.server";
import {
  isStripePaid,
  isStripeSettleEvent,
  isValidReceivableId,
  parseStripeWebhookEvent,
} from "@/lib/stripe";

// Stripe webhook na Vercel: signature is verified first, then the session
// is re-fetched from Stripe. Settlement only on confirmed paid, via RPC com
// o segredo compartilhado (BILLING_WEBHOOK_SECRET, hash no banco).
export const Route = createFileRoute("/api/billing/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secretKey = process.env.STRIPE_SECRET_KEY;
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secretKey || !webhookSecret)
          return billingJson({ code: "STRIPE_NOT_CONFIGURED" }, 503);
        if (!process.env.BILLING_WEBHOOK_SECRET)
          return billingJson({ code: "BILLING_NOT_CONFIGURED" }, 503);

        const rawBody = await request.text();
        const signatureOk = await verifyStripeSignature(
          rawBody,
          request.headers.get("stripe-signature"),
          webhookSecret,
        );
        if (!signatureOk)
          return billingJson({ code: "INVALID_SIGNATURE", error: "Assinatura inválida." }, 400);

        let parsed: unknown;
        try {
          parsed = JSON.parse(rawBody);
        } catch {
          return billingJson({ code: "INVALID_WEBHOOK", error: "Evento inválido." }, 400);
        }
        const event = parseStripeWebhookEvent(parsed);
        if (!event) return billingJson({ received: true, settled: false });
        // Reembolso confirmado desfaz a baixa (não há acesso digital para
        // revogar; a conta volta a pendente e o caixa ganha o estorno).
        if (event.type === "charge.refunded") {
          const obj = (parsed as { data?: { object?: Record<string, unknown> } }).data?.object;
          const meta = obj?.metadata as Record<string, unknown> | undefined;
          let rid = isValidReceivableId(meta?.receivable_id) ? (meta.receivable_id as string) : null;
          if (!rid && typeof obj?.payment_intent === "string") {
            const res = await stripeFetch(
              `/v1/checkout/sessions?payment_intent=${encodeURIComponent(obj.payment_intent)}&limit=1`,
              secretKey,
            );
            const list = res.ok ? ((await res.json().catch(() => null)) as { data?: Record<string, unknown>[] } | null) : null;
            const sess = list?.data?.[0];
            const sm = sess?.metadata as Record<string, unknown> | undefined;
            rid = isValidReceivableId(sm?.receivable_id)
              ? (sm.receivable_id as string)
              : isValidReceivableId(sess?.client_reference_id)
                ? (sess.client_reference_id as string)
                : null;
          }
          if (!rid) return billingJson({ received: true, settled: false, refunded: false });
          const unsettled = await unsettleAsWebhook(rid, "stripe");
          if (!unsettled.ok) return billingJson({ received: true, ...unsettled.body }, unsettled.status);
          return billingJson({ received: true, settled: false, refunded: true });
        }
        if (!isStripeSettleEvent(event.type))
          return billingJson({ received: true, settled: false });
        if (!event.sessionId)
          return billingJson({ code: "INVALID_WEBHOOK", error: "Evento sem sessão." }, 400);

        const session = await fetchStripeSession(event.sessionId, secretKey);
        if (!session)
          return billingJson(
            { code: "SESSION_NOT_FOUND", error: "Sessão não encontrada na Stripe." },
            404,
          );
        if (!isStripePaid(session)) return billingJson({ received: true, settled: false });

        const metadata = session.metadata as Record<string, unknown> | undefined;
        const receivableId = isValidReceivableId(metadata?.receivable_id)
          ? (metadata.receivable_id as string)
          : isValidReceivableId(session.client_reference_id)
            ? (session.client_reference_id as string)
            : event.receivableId;
        if (!receivableId)
          return billingJson({ code: "UNKNOWN_REFERENCE", error: "Referência desconhecida." }, 400);
        const expected = await expectedAmountCentsAsWebhook(receivableId);
        if (!paidAmountMatches(stripePaidCents(session), expected))
          return billingJson(
            { received: true, settled: false, code: "AMOUNT_MISMATCH" },
            409,
          );

        const settled = await settleAsWebhook(receivableId, "stripe");
        if (!settled.ok) return billingJson({ received: true, ...settled.body }, settled.status);
        return billingJson({ received: true, settled: true });
      },
    },
  },
});
