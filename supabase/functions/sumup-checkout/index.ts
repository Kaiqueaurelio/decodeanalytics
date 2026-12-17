import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  cors,
  fetchCheckout,
  isPaid,
  json,
  receivableIdFromReference,
  SUMUP_MIN_AMOUNT,
  sumUpReference,
  sumupFetch,
  upstreamFailure,
} from "../_shared/sumup.ts";

// Admin-only: create a SumUp hosted checkout (Pix/card link) for a
// receivable, or poll a checkout status. Settlement happens only on
// confirmed PAID. Every error carries a machine `code`; upstream failures
// also carry the sanitized SumUp code + upstream_status.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST")
    return json({ code: "METHOD_NOT_ALLOWED", error: "Método não permitido" }, 405);

  const apiKey = Deno.env.get("SUMUP_API_KEY");
  if (!apiKey)
    return json(
      {
        code: "SUMUP_NOT_CONFIGURED",
        error:
          "SumUp ainda não configurada: adicione o segredo SUMUP_API_KEY em Edge Functions → Secrets no Supabase.",
      },
      503,
    );

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey)
    return json(
      { code: "SERVER_NOT_CONFIGURED", error: "Função sem chave administrativa configurada." },
      500,
    );

  const token = req.headers.get("Authorization") ?? "";
  const caller = createClient(url, anon, { global: { headers: { Authorization: token } } });
  const { data: authData, error: authError } = await caller.auth.getUser();
  if (authError || !authData.user)
    return json({ code: "UNAUTHORIZED", error: "Sessão inválida." }, 401);

  const admin = createClient(url, serviceKey);
  const { data: roleRows, error: roleError } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id);
  if (roleError) {
    console.error(`[sumup-checkout] role lookup failed code=${roleError.code ?? "unknown"}`);
    return json(
      { code: "ROLE_LOOKUP_FAILED", error: "Não foi possível conferir sua permissão." },
      500,
    );
  }
  if (!roleRows?.some((r) => r.role === "administrador"))
    return json(
      { code: "FORBIDDEN", error: "Apenas administradores podem cobrar via SumUp." },
      403,
    );

  const body = await req.json().catch(() => ({}));

  // Polling seguro: conferir status e baixar só se PAID confirmado.
  if (body.action === "status" && typeof body.checkoutId === "string") {
    const result = await fetchCheckout(body.checkoutId, apiKey);
    if (!result.ok)
      return json(
        { ...result.failure, error: "Não foi possível conferir a cobrança na SumUp." },
        502,
      );
    const checkout = result.checkout;
    const paid = isPaid(checkout.status);
    let settled = false;
    if (paid) {
      const receivableId = receivableIdFromReference(checkout.checkout_reference);
      if (!receivableId)
        return json(
          { code: "UNKNOWN_REFERENCE", error: "Referência da cobrança desconhecida." },
          400,
        );
      const { error } = await admin.rpc("settle_receivable_and_cash", {
        p_receivable_id: receivableId,
        p_payment_method: "sumup",
      });
      if (error) {
        console.error(`[sumup-checkout] settle failed code=${error.code ?? "unknown"}`);
        return json(
          {
            code: "SETTLE_FAILED",
            error: "Pagamento confirmado, mas a baixa falhou. Tente de novo.",
          },
          500,
        );
      }
      settled = true;
    }
    return json({ status: checkout.status, paid, settled });
  }

  const receivableId = typeof body.receivableId === "string" ? body.receivableId : "";
  if (!receivableId)
    return json({ code: "RECEIVABLE_REQUIRED", error: "Informe a conta a receber." }, 400);

  const { data: receivable, error: recError } = await admin
    .from("receivables")
    .select("id,amount,status,notes,order_id,orders(production_status)")
    .eq("id", receivableId)
    .single();
  if (recError || !receivable)
    return json({ code: "RECEIVABLE_NOT_FOUND", error: "Conta a receber não encontrada." }, 404);
  if (receivable.status === "pago")
    return json({ code: "RECEIVABLE_ALREADY_PAID", error: "Esta cobrança já está paga." }, 409);
  if (receivable.status === "cancelado")
    return json(
      { code: "RECEIVABLE_CANCELLED", error: "Cobrança cancelada não pode ser cobrada." },
      409,
    );
  const order = receivable.orders as { production_status?: string } | null;
  if (order?.production_status === "cancelado")
    return json(
      {
        code: "ORDER_CANCELLED",
        error: "A OS desta cobrança está cancelada e não pode ser cobrada.",
      },
      409,
    );

  const amount = Math.round(Number(receivable.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < SUMUP_MIN_AMOUNT)
    return json(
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
    return json({ ...failure, error: "Não foi possível falar com a SumUp." }, 502);
  }
  const me = (await meRes.json().catch(() => null)) as {
    merchant_profile?: { merchant_code?: string };
  } | null;
  const merchantCode = me?.merchant_profile?.merchant_code;
  if (!meRes.ok || !merchantCode) {
    const failure = upstreamFailure("me", meRes.status, me);
    return json(
      { ...failure, error: "Não foi possível ler a conta SumUp com a chave configurada." },
      502,
    );
  }

  // return_url = webhook (POST da SumUp); redirect_url = volta do pagador.
  const returnUrl = `${url.replace(/\/$/, "")}/functions/v1/sumup-webhook`;
  const redirectUrl =
    validRedirectUrl(body.redirectUrl) ??
    validRedirectUrl(Deno.env.get("SUMUP_REDIRECT_URL")) ??
    "https://decodeanalyticsdev.vercel.app/receivables";

  let checkoutRes: Response;
  try {
    checkoutRes = await sumupFetch("/v0.1/checkouts", apiKey, {
      method: "POST",
      body: JSON.stringify({
        checkout_reference: sumUpReference(receivable.id),
        amount,
        currency: "BRL",
        merchant_code: merchantCode,
        description:
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim()
            : receivable.notes || "Cobrança Decode Analytics",
        hosted_checkout: { enabled: true },
        return_url: returnUrl,
        redirect_url: redirectUrl,
      }),
    });
  } catch {
    const failure = upstreamFailure("create-checkout network", 0, null);
    return json({ ...failure, error: "Não foi possível falar com a SumUp." }, 502);
  }
  const checkout = (await checkoutRes.json().catch(() => null)) as Record<string, unknown> | null;
  if (!checkoutRes.ok || !checkout?.id) {
    const failure = upstreamFailure("create-checkout", checkoutRes.status, checkout);
    return json(
      { ...failure, error: "A SumUp não criou a cobrança. Confira o código e tente de novo." },
      502,
    );
  }

  const paymentUrl =
    typeof checkout.hosted_checkout_url === "string" ? checkout.hosted_checkout_url : "";
  if (!paymentUrl) {
    console.error("[sumup-checkout] hosted_checkout_url ausente na resposta da SumUp");
    return json(
      {
        code: "SUMUP_HOSTED_URL_MISSING",
        error: "A SumUp criou a cobrança sem link de pagamento. Tente de novo.",
        checkoutId: checkout.id,
      },
      502,
    );
  }

  return json({
    checkoutId: checkout.id,
    status: checkout.status ?? "PENDING",
    amount,
    paymentUrl,
  });
});

/** Só https sem credenciais embutidas pode ser destino pós-pagamento. */
function validRedirectUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
