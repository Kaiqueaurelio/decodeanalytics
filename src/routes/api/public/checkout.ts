import { createFileRoute } from "@tanstack/react-router";
import { getRequestIP } from "@tanstack/react-start/server";
import {
  anonSupabaseClient,
  billingJson,
  expectedAmountCentsAsWebhook,
  fetchStripeSession,
  fetchSumUpCheckout,
  paidAmountMatches,
  settleAsWebhook,
  siteUrl,
  stripeFetch,
  stripePaidCents,
  sumupFetch,
  sumupPaidCents,
  upstreamFailure,
} from "@/lib/billing.server";
import {
  availablePixMethod,
  buildCheckoutPayload,
  isSumUpPaid,
  parsePixArtifact,
} from "@/lib/sumup";
import { isStripePaid } from "@/lib/stripe";
import { buildPixCopyPaste } from "@/lib/pix-brcode";
import { consumePublicRateLimit } from "@/lib/public-rate-limit";

// Checkout público da loja: pedido nasce no servidor (RPC com segredo),
// preço/total do catálogo do banco, cupom validado no servidor. Baixa só
// com pagamento confirmado no provedor (webhook ou polling aqui), igual
// ao billing do painel. Pix direto: baixa manual após conferir.
type Method = "pix_direto" | "sumup_pix" | "sumup_card" | "stripe";

async function rpc<T>(
  fn: string,
  args: Record<string, unknown>,
): Promise<{ data: T | null; error: { message?: string } | null }> {
  const client = anonSupabaseClient();
  if (!client) return { data: null, error: { message: "Servidor sem Supabase configurado." } };
  const call = client.rpc.bind(client) as unknown as (
    f: string,
    a: Record<string, unknown>,
  ) => Promise<{ data: T | null; error: { message?: string } | null }>;
  try {
    return await call(fn, args);
  } catch {
    return { data: null, error: { message: "Falha ao falar com o banco." } };
  }
}

export const Route = createFileRoute("/api/public/checkout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.BILLING_WEBHOOK_SECRET;
        if (!secret)
          return billingJson(
            { code: "CHECKOUT_NOT_CONFIGURED", error: "Checkout ainda não configurado." },
            503,
          );
        let ip = "unknown";
        try {
          ip = getRequestIP({ xForwardedFor: true }) || "unknown";
        } catch {
          /* segue */
        }
        if (!consumePublicRateLimit(`checkout:${ip}`))
          return billingJson(
            { code: "RATE_LIMIT", error: "Muitas tentativas. Aguarde um minuto e tente de novo." },
            429,
          );

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

        // Polling público: só baixa com pago confirmado + valor exato.
        if (body.action === "status") {
          const provider = body.provider;
          const checkoutId = typeof body.checkoutId === "string" ? body.checkoutId : "";
          const receivableId = typeof body.receivableId === "string" ? body.receivableId : "";
          if (!checkoutId || !receivableId)
            return billingJson({ code: "STATUS_PARAMS", error: "Informe a cobrança." }, 400);
          const expected = await expectedAmountCentsAsWebhook(receivableId);
          if (provider === "sumup") {
            const key = process.env.SUMUP_API_KEY;
            if (!key) return billingJson({ code: "SUMUP_NOT_CONFIGURED" }, 503);
            const result = await fetchSumUpCheckout(checkoutId, key);
            if (!result.ok)
              return billingJson(
                { ...result.failure, error: "Não foi possível conferir agora." },
                502,
              );
            const paid = isSumUpPaid(result.checkout.status);
            let settled = false;
            if (paid && paidAmountMatches(sumupPaidCents(result.checkout), expected)) {
              settled = (await settleAsWebhook(receivableId, "sumup")).ok;
            }
            return billingJson({ status: result.checkout.status, paid, settled });
          }
          if (provider === "stripe") {
            const key = process.env.STRIPE_SECRET_KEY;
            if (!key) return billingJson({ code: "STRIPE_NOT_CONFIGURED" }, 503);
            const session = await fetchStripeSession(checkoutId, key);
            if (!session) return billingJson({ code: "SESSION_NOT_FOUND" }, 404);
            const paid = isStripePaid(session);
            let settled = false;
            if (paid && paidAmountMatches(stripePaidCents(session), expected)) {
              settled = (await settleAsWebhook(receivableId, "stripe")).ok;
            }
            return billingJson({
              status: session.status,
              paymentStatus: session.payment_status,
              paid,
              settled,
            });
          }
          return billingJson({ code: "STATUS_PROVIDER", error: "Provedor inválido." }, 400);
        }

        const method = body.method as Method;
        if (!["pix_direto", "sumup_pix", "sumup_card", "stripe"].includes(method))
          return billingJson(
            { code: "METHOD_REQUIRED", error: "Escolha como pagar: Pix, SumUp ou Stripe." },
            400,
          );
        const items = Array.isArray(body.items) ? body.items : [];
        const cleanItems = items.slice(0, 20).map((i) => {
          const item = (i ?? {}) as Record<string, unknown>;
          return {
            service_id: String(item.service_id ?? item.id ?? ""),
            quantity: Number(item.quantity ?? 0),
          };
        });

        const { data: order, error } = await rpc<Record<string, unknown>>(
          "create_public_checkout_order",
          {
            p_secret: secret,
            p_name: String(body.name ?? ""),
            p_whatsapp: String(body.whatsapp ?? ""),
            p_items: cleanItems,
            p_coupon: typeof body.coupon === "string" ? body.coupon : null,
            p_art_note: typeof body.artNote === "string" ? body.artNote.slice(0, 500) : null,
          },
        );
        if (error || !order) {
          const message = (error?.message ?? "Não foi possível criar o pedido.").replace(
            /^.*?:\s*/,
            "",
          );
          return billingJson({ code: "ORDER_FAILED", error: message.slice(0, 240) }, 400);
        }
        const receivableId = String(order.receivable_id);
        const total = Number(order.total);
        const description = `Pedido da loja online #${order.order_number} — Decode Analytics`;
        const base = {
          orderId: order.order_id,
          orderNumber: order.order_number,
          receivableId,
          subtotal: Number(order.subtotal),
          discount: Number(order.discount),
          total,
          method,
        };

        if (method === "pix_direto") {
          const pixKey = typeof order.pix_key === "string" ? order.pix_key : "";
          if (!pixKey)
            return billingJson(
              {
                ...base,
                code: "PIX_NOT_CONFIGURED",
                error: "Pix direto ainda não configurado. Escolha SumUp ou Stripe.",
              },
              503,
            );
          const pixCopyPaste = buildPixCopyPaste({
            pixKey,
            amount: total,
            merchantName: "DECODE ANALYTICS",
            merchantCity: "CARAPICUIBA",
            txid: `DECODE${order.order_number}`,
          });
          await rpc("save_public_charge", {
            p_secret: secret,
            p_receivable_id: receivableId,
            p_provider: "pix_direto",
            p_method: "pix",
            p_checkout_id: `pix-${order.order_number}`,
            p_pix_code: pixCopyPaste,
          });
          return billingJson({
            ...base,
            pixCopyPaste,
            pixReference: `DECODE${order.order_number}`,
            manualSettle: true,
          });
        }

        if (method === "stripe") {
          const key = process.env.STRIPE_SECRET_KEY;
          if (!key)
            return billingJson(
              { ...base, code: "STRIPE_NOT_CONFIGURED", error: "Stripe não configurada." },
              503,
            );
          const cents = Math.round(total * 100);
          async function createSession(methods: string[]) {
            const form = new URLSearchParams();
            form.set("mode", "payment");
            form.set("client_reference_id", receivableId);
            form.set("metadata[receivable_id]", receivableId);
            form.set("payment_intent_data[metadata][receivable_id]", receivableId);
            form.set("success_url", `${siteUrl()}/carrinho?pedido=${order!.order_number}&pago=1`);
            form.set(
              "cancel_url",
              `${siteUrl()}/carrinho?pedido=${order!.order_number}&cancelado=1`,
            );
            form.set("expires_at", String(Math.floor(Date.now() / 1000) + 23 * 60 * 60));
            methods.forEach((m, i) => form.set(`payment_method_types[${i}]`, m));
            form.set("line_items[0][quantity]", "1");
            form.set("line_items[0][price_data][currency]", "brl");
            form.set("line_items[0][price_data][unit_amount]", String(cents));
            form.set("line_items[0][price_data][product_data][name]", description.slice(0, 120));
            return stripeFetch("/v1/checkout/sessions", key!, {
              method: "POST",
              form,
              idempotencyKey: `decode-public-${receivableId}`,
            });
          }
          let res = await createSession(["card", "pix"]);
          let session = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          if (!res.ok || !session?.url) {
            res = await createSession(["card"]);
            session = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          }
          if (!res.ok || !session?.id || !session?.url)
            return billingJson(
              {
                ...base,
                code: "STRIPE_FAILED",
                error: "A Stripe não criou a cobrança. Tente Pix ou SumUp.",
              },
              502,
            );
          await rpc("save_public_charge", {
            p_secret: secret,
            p_receivable_id: receivableId,
            p_provider: "stripe",
            p_method: "stripe",
            p_checkout_id: String(session.id),
            p_url: String(session.url),
            p_expires_at: new Date(Date.now() + 23 * 3600_000).toISOString(),
          });
          return billingJson({
            ...base,
            provider: "stripe",
            checkoutId: session.id,
            paymentUrl: session.url,
          });
        }

        // SumUp Pix (artefato) ou cartão (hosted)
        const key = process.env.SUMUP_API_KEY;
        if (!key)
          return billingJson(
            { ...base, code: "SUMUP_NOT_CONFIGURED", error: "SumUp não configurada." },
            503,
          );
        const meRes = await sumupFetch("/v0.1/me", key).catch(() => null);
        const me = meRes
          ? ((await meRes.json().catch(() => null)) as {
              merchant_profile?: { merchant_code?: string };
            } | null)
          : null;
        const merchantCode = me?.merchant_profile?.merchant_code;
        if (!meRes?.ok || !merchantCode) {
          const failure = upstreamFailure("public me", meRes?.status ?? 0, me);
          return billingJson(
            { ...base, ...failure, error: "Não foi possível falar com a SumUp." },
            502,
          );
        }
        const sumupMethod = method === "sumup_pix" ? "pix" : "card";
        const checkoutRes = await sumupFetch("/v0.1/checkouts", key, {
          method: "POST",
          body: JSON.stringify(
            buildCheckoutPayload({
              receivableId,
              amount: total,
              merchantCode,
              method: sumupMethod,
              description,
              returnUrl: `${siteUrl()}/api/billing/sumup-webhook`,
              redirectUrl: `${siteUrl()}/carrinho?pedido=${order.order_number}`,
            }),
          ),
        }).catch(() => null);
        const checkout = checkoutRes
          ? ((await checkoutRes.json().catch(() => null)) as Record<string, unknown> | null)
          : null;
        if (!checkoutRes?.ok || !checkout?.id) {
          const failure = upstreamFailure(
            "public create-checkout",
            checkoutRes?.status ?? 0,
            checkout,
          );
          return billingJson(
            {
              ...base,
              ...failure,
              error: "A SumUp não criou a cobrança. Tente Stripe ou Pix direto.",
            },
            502,
          );
        }
        const checkoutId = String(checkout.id);
        if (sumupMethod === "card") {
          const paymentUrl =
            typeof checkout.hosted_checkout_url === "string" ? checkout.hosted_checkout_url : "";
          if (!paymentUrl)
            return billingJson(
              {
                ...base,
                code: "SUMUP_HOSTED_URL_MISSING",
                error: "A SumUp não devolveu o link. Tente de novo.",
              },
              502,
            );
          await rpc("save_public_charge", {
            p_secret: secret,
            p_receivable_id: receivableId,
            p_provider: "sumup",
            p_method: "card",
            p_checkout_id: checkoutId,
            p_url: paymentUrl,
          });
          return billingJson({ ...base, provider: "sumup", checkoutId, paymentUrl });
        }
        const methodsRes = await sumupFetch(
          `/v0.1/checkouts/${encodeURIComponent(checkoutId)}/payment-methods`,
          key,
        ).catch(() => null);
        const methods = methodsRes ? await methodsRes.json().catch(() => null) : null;
        const pixMethod = methodsRes?.ok ? availablePixMethod(methods) : null;
        if (!pixMethod)
          return billingJson(
            {
              ...base,
              code: "SUMUP_PIX_NOT_ENABLED",
              error: "Pix SumUp indisponível agora. Use Pix direto ou Stripe.",
            },
            422,
          );
        const processRes = await sumupFetch(
          `/v0.1/checkouts/${encodeURIComponent(checkoutId)}`,
          key,
          {
            method: "PUT",
            body: JSON.stringify({ payment_type: pixMethod }),
          },
        ).catch(() => null);
        const processed = processRes
          ? ((await processRes.json().catch(() => null)) as Record<string, unknown> | null)
          : null;
        const artifact = processed ? parsePixArtifact(processed) : null;
        if (!processRes?.ok || !artifact)
          return billingJson(
            {
              ...base,
              code: "SUMUP_PIX_FAILED",
              error: "A SumUp não gerou o Pix. Use Pix direto ou Stripe.",
            },
            502,
          );
        await rpc("save_public_charge", {
          p_secret: secret,
          p_receivable_id: receivableId,
          p_provider: "sumup",
          p_method: pixMethod,
          p_checkout_id: checkoutId,
          p_pix_code: artifact.copyPaste,
          p_expires_at: artifact.validUntil,
        });
        return billingJson({
          ...base,
          provider: "sumup",
          checkoutId,
          pixCopyPaste: artifact.copyPaste,
          pixQrImageUrl: artifact.qrImageUrl,
          pixValidUntil: artifact.validUntil,
          pixReference: checkoutId,
        });
      },
    },
  },
});
