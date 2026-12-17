import { createFileRoute } from "@tanstack/react-router";
import {
  billingJson,
  fetchSumUpCheckout,
  loadReceivable,
  requireBillingAdmin,
  settleAsAdmin,
  siteUrl,
  sumupFetch,
  upstreamFailure,
  validRedirectUrl,
} from "@/lib/billing.server";
import {
  buildCheckoutPayload,
  isSumUpPaid,
  parseSumUpMethod,
  receivableIdFromReference,
  SUMUP_MIN_AMOUNT,
} from "@/lib/sumup";

// Admin-only: create a SumUp hosted checkout (Pix/card link) for a
// receivable, or poll a checkout status. Settlement happens only on
// confirmed PAID. Roda na Vercel com a sessão do administrador (RLS);
// SUMUP_API_KEY vive só nas variáveis de ambiente da Vercel.
export const Route = createFileRoute("/api/billing/sumup-checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env.SUMUP_API_KEY;
        if (!apiKey)
          return billingJson(
            {
              code: "SUMUP_NOT_CONFIGURED",
              error:
                "SumUp ainda não configurada: adicione SUMUP_API_KEY nas variáveis de ambiente do projeto na Vercel.",
            },
            503,
          );

        const gate = await requireBillingAdmin(
          request,
          "Apenas administradores podem cobrar via SumUp.",
        );
        if (!gate.ok) return gate.response;
        const client = gate.client;

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

        // Polling seguro: conferir status e baixar só se PAID confirmado.
        if (body.action === "status" && typeof body.checkoutId === "string") {
          const result = await fetchSumUpCheckout(body.checkoutId, apiKey);
          if (!result.ok)
            return billingJson(
              { ...result.failure, error: "Não foi possível conferir a cobrança na SumUp." },
              502,
            );
          const checkout = result.checkout;
          const paid = isSumUpPaid(checkout.status);
          let settled = false;
          if (paid) {
            const receivableId = receivableIdFromReference(checkout.checkout_reference);
            if (!receivableId)
              return billingJson(
                { code: "UNKNOWN_REFERENCE", error: "Referência da cobrança desconhecida." },
                400,
              );
            const error = await settleAsAdmin(client, receivableId, "sumup");
            if (error) {
              console.error(`[sumup-checkout] settle failed code=${error.code ?? "unknown"}`);
              return billingJson(
                {
                  code: "SETTLE_FAILED",
                  error: "Pagamento confirmado, mas a baixa falhou. Tente de novo.",
                },
                500,
              );
            }
            settled = true;
          }
          return billingJson({ status: checkout.status, paid, settled });
        }

        const receivableId = typeof body.receivableId === "string" ? body.receivableId : "";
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
        if (receivable.status === "pago")
          return billingJson(
            { code: "RECEIVABLE_ALREADY_PAID", error: "Esta cobrança já está paga." },
            409,
          );
        if (receivable.status === "cancelado")
          return billingJson(
            { code: "RECEIVABLE_CANCELLED", error: "Cobrança cancelada não pode ser cobrada." },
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

        const amount = Math.round(Number(receivable.amount) * 100) / 100;
        if (!Number.isFinite(amount) || amount < SUMUP_MIN_AMOUNT)
          return billingJson(
            {
              code: "AMOUNT_BELOW_MINIMUM",
              error: `A SumUp só aceita cobrança a partir de R$ ${SUMUP_MIN_AMOUNT.toFixed(2).replace(".", ",")}. Valor atual: R$ ${Number.isFinite(amount) ? amount.toFixed(2).replace(".", ",") : "inválido"}.`,
            },
            400,
          );

        let meRes: Response;
        try {
          meRes = await sumupFetch("/v0.1/me", apiKey);
        } catch {
          const failure = upstreamFailure("me network", 0, null);
          return billingJson({ ...failure, error: "Não foi possível falar com a SumUp." }, 502);
        }
        const me = (await meRes.json().catch(() => null)) as {
          merchant_profile?: { merchant_code?: string };
        } | null;
        const merchantCode = me?.merchant_profile?.merchant_code;
        if (!meRes.ok || !merchantCode) {
          const failure = upstreamFailure("me", meRes.status, me);
          return billingJson(
            { ...failure, error: "Não foi possível ler a conta SumUp com a chave configurada." },
            502,
          );
        }

        // return_url = webhook (POST da SumUp) nesta mesma Vercel;
        // redirect_url = volta do pagador.
        const returnUrl = `${siteUrl()}/api/billing/sumup-webhook`;
        const redirectUrl =
          validRedirectUrl(body.redirectUrl) ??
          validRedirectUrl(process.env.SUMUP_REDIRECT_URL) ??
          "https://decodeanalyticsdev.vercel.app/receivables";

        let checkoutRes: Response;
        try {
          checkoutRes = await sumupFetch("/v0.1/checkouts", apiKey, {
            method: "POST",
            body: JSON.stringify(
              buildCheckoutPayload({
                receivableId: receivable.id,
                amount,
                merchantCode,
                // Pix e cartão são links separados na SumUp; padrão Pix.
                method: parseSumUpMethod(body.method),
                description:
                  typeof body.description === "string" && body.description.trim()
                    ? body.description.trim()
                    : receivable.notes || "Cobrança Decode Analytics",
                returnUrl,
                redirectUrl,
              }),
            ),
          });
        } catch {
          const failure = upstreamFailure("create-checkout network", 0, null);
          return billingJson({ ...failure, error: "Não foi possível falar com a SumUp." }, 502);
        }
        const checkout = (await checkoutRes.json().catch(() => null)) as Record<
          string,
          unknown
        > | null;
        if (!checkoutRes.ok || !checkout?.id) {
          const failure = upstreamFailure("create-checkout", checkoutRes.status, checkout);
          return billingJson(
            {
              ...failure,
              error:
                parseSumUpMethod(body.method) === "pix"
                  ? "A SumUp não criou a cobrança Pix. Confira o código e tente de novo, ou use SumUp cartão/Stripe."
                  : "A SumUp não criou a cobrança. Confira o código e tente de novo.",
            },
            502,
          );
        }

        const paymentUrl =
          typeof checkout.hosted_checkout_url === "string" ? checkout.hosted_checkout_url : "";
        if (!paymentUrl) {
          console.error("[sumup-checkout] hosted_checkout_url ausente na resposta da SumUp");
          return billingJson(
            {
              code: "SUMUP_HOSTED_URL_MISSING",
              error: "A SumUp criou a cobrança sem link de pagamento. Tente de novo.",
              checkoutId: checkout.id,
            },
            502,
          );
        }

        return billingJson({
          checkoutId: checkout.id,
          status: checkout.status ?? "PENDING",
          amount,
          paymentUrl,
        });
      },
    },
  },
});
