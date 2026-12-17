import { createFileRoute } from "@tanstack/react-router";
import {
  billingJson,
  fetchSumUpCheckout,
  loadReceivable,
  paidAmountMatches,
  receivableCents,
  requireBillingAdmin,
  saveChargeRecord,
  settleAsAdmin,
  settleErrorDetail,
  siteUrl,
  sumupFetch,
  sumupPaidCents,
  unsettleAsAdmin,
  upstreamFailure,
  validRedirectUrl,
} from "@/lib/billing.server";
import {
  availablePixMethod,
  buildCheckoutPayload,
  isSumUpPaid,
  parsePixArtifact,
  parseSumUpMethod,
  receivableIdFromReference,
  SUMUP_MIN_AMOUNT,
} from "@/lib/sumup";

// Admin-only: cobrar uma conta a receber via SumUp ou consultar status.
// Cartão = hosted checkout (link). Pix = fluxo de artefato APM (hosted
// só mostra cartão/carteiras, provado ao vivo): criar checkout sem
// hosted, consultar payment-methods, processar com pix/qr_code_pix e
// devolver o copia-e-cola. Baixa só com PAID confirmado (webhook ou
// polling). Roda na Vercel com a sessão do administrador (RLS);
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
          if (String(checkout.status ?? "").toUpperCase() === "REFUNDED") {
            const rid = receivableIdFromReference(checkout.checkout_reference);
            if (rid) await unsettleAsAdmin(client, rid, "sumup");
            return billingJson({ status: checkout.status, paid: false, settled: false, refunded: true });
          }
          const paid = isSumUpPaid(checkout.status);
          let settled = false;
          if (paid) {
            const receivableId = receivableIdFromReference(checkout.checkout_reference);
            if (!receivableId)
              return billingJson(
                { code: "UNKNOWN_REFERENCE", error: "Referência da cobrança desconhecida." },
                400,
              );
            const receivable = await loadReceivable(client, receivableId);
            if (!paidAmountMatches(sumupPaidCents(checkout), receivableCents(receivable?.amount)))
              return billingJson(
                { code: "AMOUNT_MISMATCH", error: "Valor pago difere do valor da conta; baixa não feita.", paid, settled: false },
                409,
              );
            const error = await settleAsAdmin(client, receivableId, "sumup");
            if (error) {
              console.error(`[sumup-checkout] settle failed code=${error.code ?? "unknown"}`);
              return billingJson(
                {
                  code: "SETTLE_FAILED",
                  error: "Pagamento confirmado, mas a baixa falhou. Tente de novo.",
                  detail: settleErrorDetail(error),
                },
                500,
              );
            }
            settled = true;
          }
          return billingJson({ status: checkout.status, paid, settled });
        }

        // Cancelar: desativa o checkout na SumUp (best-effort do cliente).
        if (body.action === "cancel" && typeof body.checkoutId === "string") {
          try {
            const res = await sumupFetch(
              `/v0.1/checkouts/${encodeURIComponent(body.checkoutId)}`,
              apiKey,
              { method: "DELETE" },
            );
            if (!res.ok)
              return billingJson(
                { code: "SUMUP_CANCEL_FAILED", error: "A SumUp não desativou a cobrança." },
                502,
              );
            return billingJson({ cancelled: true });
          } catch {
            return billingJson(
              { code: "SUMUP_CANCEL_FAILED", error: "Não foi possível falar com a SumUp." },
              502,
            );
          }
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

        const method = parseSumUpMethod(body.method);
        if (method === "pix") {
          // Fluxo de artefato Pix: métodos disponíveis da conta neste
          // checkout → processar → copia-e-cola. Sem Pix disponível,
          // erro honesto: nunca devolver link de cartão como se fosse Pix.
          const checkoutId = String(checkout.id);
          let methodsRes: Response;
          try {
            methodsRes = await sumupFetch(
              `/v0.1/checkouts/${encodeURIComponent(checkoutId)}/payment-methods`,
              apiKey,
            );
          } catch {
            const failure = upstreamFailure("payment-methods network", 0, null);
            return billingJson({ ...failure, error: "Não foi possível falar com a SumUp." }, 502);
          }
          const methods = (await methodsRes.json().catch(() => null)) as unknown;
          if (!methodsRes.ok) {
            const failure = upstreamFailure("payment-methods", methodsRes.status, methods);
            return billingJson(
              { ...failure, error: "Não foi possível conferir o Pix na sua conta SumUp." },
              502,
            );
          }
          const pixMethod = availablePixMethod(methods);
          if (!pixMethod) {
            return billingJson(
              {
                code: "SUMUP_PIX_NOT_ENABLED",
                error:
                  "Pix não habilitado na sua conta SumUp — use Stripe ou Pix direto, ou peça a ativação do Pix à SumUp.",
                checkoutId,
              },
              422,
            );
          }
          let processRes: Response;
          try {
            processRes = await sumupFetch(
              `/v0.1/checkouts/${encodeURIComponent(checkoutId)}`,
              apiKey,
              {
                method: "PUT",
                body: JSON.stringify({ payment_type: pixMethod }),
              },
            );
          } catch {
            const failure = upstreamFailure("process-pix network", 0, null);
            return billingJson({ ...failure, error: "Não foi possível falar com a SumUp." }, 502);
          }
          const processed = (await processRes.json().catch(() => null)) as Record<
            string,
            unknown
          > | null;
          if (!processRes.ok || !processed) {
            const failure = upstreamFailure("process-pix", processRes.status, processed);
            return billingJson(
              {
                ...failure,
                error:
                  "A SumUp não gerou o Pix. Confira o código e tente de novo, ou use SumUp cartão/Stripe.",
              },
              502,
            );
          }
          const artifact = parsePixArtifact(processed);
          if (!artifact) {
            console.error("[sumup-checkout] artefato Pix ausente na resposta da SumUp");
            return billingJson(
              {
                code: "SUMUP_PIX_ARTIFACT_MISSING",
                error:
                  "A SumUp processou sem devolver o código Pix. Tente de novo ou use Stripe/Pix direto.",
                checkoutId,
              },
              502,
            );
          }
          await saveChargeRecord(client, receivable.id, {
            provider: "sumup",
            method: pixMethod,
            checkoutId,
            pixCode: artifact.copyPaste,
            status: "pendente",
            expiresAt: artifact.validUntil,
          });
          return billingJson({
            checkoutId,
            status: processed.status ?? checkout.status ?? "PENDING",
            amount,
            pixMethod,
            pixCopyPaste: artifact.copyPaste,
            pixQrImageUrl: artifact.qrImageUrl,
            pixValidUntil: artifact.validUntil,
          });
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

        await saveChargeRecord(client, receivable.id, {
          provider: "sumup",
          method: "card",
          checkoutId: String(checkout.id),
          url: paymentUrl,
          status: "pendente",
        });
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
