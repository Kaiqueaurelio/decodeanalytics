import { createFileRoute } from "@tanstack/react-router";
import {
  billingJson,
  expectedAmountCentsAsWebhook,
  fetchSumUpCheckout,
  paidAmountMatches,
  settleAsWebhook,
  sumupPaidCents,
  unsettleAsWebhook,
} from "@/lib/billing.server";
import { isSumUpPaid, parseSumUpWebhook, receivableIdFromReference } from "@/lib/sumup";

// SumUp webhook (return_url do checkout), sem JWT, na Vercel. O payload
// nunca é confiável: reconsultamos o checkout na SumUp com a chave do
// servidor e só baixamos com PAID/SUCCESSFUL confirmado, via RPC com o
// segredo compartilhado (BILLING_WEBHOOK_SECRET, hash no banco).
export const Route = createFileRoute("/api/billing/sumup-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const payload = await request.json().catch(() => null);
        const webhook = parseSumUpWebhook(payload);
        if (!webhook)
          return billingJson({ code: "INVALID_WEBHOOK", error: "Webhook inválido." }, 400);

        const apiKey = process.env.SUMUP_API_KEY;
        if (!apiKey) return billingJson({ code: "SUMUP_NOT_CONFIGURED" }, 503);
        if (!process.env.BILLING_WEBHOOK_SECRET)
          return billingJson({ code: "BILLING_NOT_CONFIGURED" }, 503);

        const result = await fetchSumUpCheckout(webhook.checkoutId, apiKey);
        if (!result.ok) return billingJson({ ...result.failure, settled: false }, 502);
        const checkout = result.checkout;
        if (String(checkout.status ?? "").toUpperCase() === "REFUNDED") {
          const rid = receivableIdFromReference(checkout.checkout_reference);
          if (!rid) return billingJson({ status: checkout.status, settled: false, refunded: false });
          const unsettled = await unsettleAsWebhook(rid, "sumup");
          if (!unsettled.ok)
            return billingJson({ status: checkout.status, ...unsettled.body }, unsettled.status);
          return billingJson({ status: checkout.status, settled: false, refunded: true });
        }
        if (!isSumUpPaid(checkout.status))
          return billingJson({ status: checkout.status, settled: false });

        const receivableId = receivableIdFromReference(checkout.checkout_reference);
        if (!receivableId)
          return billingJson({ code: "UNKNOWN_REFERENCE", error: "Referência desconhecida." }, 400);
        const expected = await expectedAmountCentsAsWebhook(receivableId);
        if (!paidAmountMatches(sumupPaidCents(checkout), expected))
          return billingJson({ status: checkout.status, settled: false, code: "AMOUNT_MISMATCH" }, 409);

        const settled = await settleAsWebhook(receivableId, "sumup");
        if (!settled.ok)
          return billingJson({ status: checkout.status, ...settled.body }, settled.status);
        return billingJson({ status: checkout.status, settled: true });
      },
    },
  },
});
