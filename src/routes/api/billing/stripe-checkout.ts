import { createFileRoute } from "@tanstack/react-router";
import {
  billingJson,
  fetchStripeSession,
  loadReceivable,
  requireBillingAdmin,
  saveChargeRecord,
  paidAmountMatches,
  receivableCents,
  settleAsAdmin,
  siteUrl,
  stripePaidCents,
  stripeFetch,
} from "@/lib/billing.server";
import { amountToCents, isStripePaid, isValidReceivableId } from "@/lib/stripe";

// Admin-only: create a Stripe Checkout link (Pix/card) for a receivable, or
// poll a session status. Settlement happens only on confirmed paid. Roda na
// Vercel com a sessão do administrador (RLS); STRIPE_SECRET_KEY vive só nas
// variáveis de ambiente da Vercel.
export const Route = createFileRoute("/api/billing/stripe-checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secretKey = process.env.STRIPE_SECRET_KEY;
        if (!secretKey)
          return billingJson(
            {
              code: "STRIPE_NOT_CONFIGURED",
              error:
                "Stripe ainda não configurada: adicione STRIPE_SECRET_KEY nas variáveis de ambiente do projeto na Vercel.",
            },
            503,
          );

        const gate = await requireBillingAdmin(
          request,
          "Apenas administradores podem cobrar via Stripe.",
        );
        if (!gate.ok) return gate.response;
        const client = gate.client;

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

        // Polling seguro: conferir status e baixar só se pago confirmado.
        if (body.action === "status" && typeof body.sessionId === "string") {
          const session = await fetchStripeSession(body.sessionId, secretKey);
          if (!session)
            return billingJson(
              { code: "SESSION_NOT_FOUND", error: "Cobrança não encontrada na Stripe." },
              404,
            );
          const paid = isStripePaid(session);
          let settled = false;
          if (paid) {
            const metadata = session.metadata as Record<string, unknown> | undefined;
            const receivableId = isValidReceivableId(metadata?.receivable_id)
              ? (metadata.receivable_id as string)
              : isValidReceivableId(session.client_reference_id)
                ? (session.client_reference_id as string)
                : null;
            if (receivableId) {
              const receivable = await loadReceivable(client, receivableId);
              if (!paidAmountMatches(stripePaidCents(session), receivableCents(receivable?.amount)))
                return billingJson(
                  { code: "AMOUNT_MISMATCH", error: "Valor pago difere do valor da conta; baixa não feita.", paid, settled: false },
                  409,
                );
              const error = await settleAsAdmin(client, receivableId, "stripe");
              settled = !error;
            }
          }
          return billingJson({
            status: session.status,
            paymentStatus: session.payment_status,
            paid,
            settled,
          });
        }

        // Cancelar: expira a sessão na Stripe (best-effort do cliente).
        if (body.action === "cancel" && typeof body.sessionId === "string") {
          try {
            const res = await stripeFetch(
              `/v1/checkout/sessions/${encodeURIComponent(body.sessionId)}/expire`,
              secretKey,
              { method: "POST" },
            );
            if (!res.ok)
              return billingJson(
                { code: "STRIPE_CANCEL_FAILED", error: "A Stripe não expirou a cobrança." },
                502,
              );
            return billingJson({ cancelled: true });
          } catch {
            return billingJson(
              { code: "STRIPE_CANCEL_FAILED", error: "Não foi possível falar com a Stripe." },
              502,
            );
          }
        }

        const receivableId = isValidReceivableId(body.receivableId)
          ? (body.receivableId as string)
          : null;
        if (!receivableId)
          return billingJson(
            { code: "RECEIVABLE_REQUIRED", error: "Informe a conta a receber." },
            400,
          );

        const receivable = await loadReceivable(client, receivableId);
        if (!receivable)
          return billingJson(
            { code: "RECEIVABLE_NOT_FOUND", error: "Conta a receber não encontrada." },
            404,
          );
        const status = String(receivable.status ?? "").toLowerCase();
        if (status === "pago")
          return billingJson(
            { code: "RECEIVABLE_ALREADY_PAID", error: "Esta cobrança já está paga." },
            409,
          );
        if (status.includes("cancel"))
          return billingJson(
            {
              code: "RECEIVABLE_CANCELLED",
              error: "Esta cobrança está cancelada e não pode ser cobrada.",
            },
            409,
          );
        if (receivable.orders?.production_status === "cancelado")
          return billingJson(
            {
              code: "ORDER_CANCELLED",
              error: "A OS desta cobrança está cancelada e não pode ser cobrada.",
            },
            409,
          );
        const cents = amountToCents(receivable.amount);
        if (!cents)
          return billingJson({ code: "INVALID_AMOUNT", error: "Valor da cobrança inválido." }, 400);

        const base = siteUrl();
        const description =
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim()
            : receivable.notes || "Cobrança Decode Analytics";

        async function createSession(paymentMethods: string[]) {
          const form = new URLSearchParams();
          form.set("mode", "payment");
          form.set("client_reference_id", receivable!.id);
          form.set("metadata[receivable_id]", receivable!.id);
          form.set("payment_intent_data[metadata][receivable_id]", receivable!.id);
          form.set("success_url", `${base}/receivables?stripe=ok`);
          form.set("cancel_url", `${base}/receivables?stripe=cancelado`);
          form.set("expires_at", String(Math.floor(Date.now() / 1000) + 23 * 60 * 60));
          paymentMethods.forEach((m, i) => form.set(`payment_method_types[${i}]`, m));
          form.set("line_items[0][quantity]", "1");
          form.set("line_items[0][price_data][currency]", "brl");
          form.set("line_items[0][price_data][unit_amount]", String(cents));
          form.set("line_items[0][price_data][product_data][name]", description.slice(0, 120));
          const hourBucket = new Date().toISOString().slice(0, 13);
          return stripeFetch("/v1/checkout/sessions", secretKey!, {
            method: "POST",
            form,
            idempotencyKey: `decode-stripe-${receivable!.id}-${cents}-${paymentMethods.join("-")}-${hourBucket}`,
          });
        }

        // Pix+cartão; se a conta ainda não tiver Pix ativo, cai para cartão.
        let res = await createSession(["card", "pix"]);
        let session = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok || !session?.url) {
          res = await createSession(["card"]);
          session = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        }
        if (!res.ok || !session?.id || !session?.url) {
          const stripeError = (session?.error as Record<string, unknown> | undefined)?.message;
          return billingJson(
            {
              code: "STRIPE_CHECKOUT_FAILED",
              error:
                typeof stripeError === "string" && stripeError
                  ? `A Stripe recusou a cobrança: ${stripeError}`
                  : "A Stripe não criou a cobrança. Confira a chave e tente de novo.",
            },
            502,
          );
        }

        await saveChargeRecord(client, receivable.id, {
          provider: "stripe",
          method: "stripe",
          checkoutId: String(session.id),
          url: String(session.url),
          status: "pendente",
          expiresAt: new Date(Date.now() + 23 * 60 * 60 * 1000).toISOString(),
        });
        return billingJson({
          sessionId: session.id,
          status: session.status ?? "open",
          amount: cents / 100,
          paymentUrl: session.url,
        });
      },
    },
  },
});
