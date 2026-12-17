import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  cors,
  fetchCheckout,
  isPaid,
  json,
  receivableIdFromReference,
  sumupFetch,
} from "../_shared/sumup.ts";

// Admin-only: create a SumUp checkout (Pix/card link) for a receivable, or
// poll a checkout status. Settlement happens only on confirmed PAID.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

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
  if (!serviceKey) return json({ error: "Função sem chave administrativa configurada." }, 500);

  const token = req.headers.get("Authorization") ?? "";
  const caller = createClient(url, anon, { global: { headers: { Authorization: token } } });
  const { data: authData, error: authError } = await caller.auth.getUser();
  if (authError || !authData.user) return json({ error: "Sessão inválida." }, 401);

  const admin = createClient(url, serviceKey);
  const { data: roleRows } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id);
  if (!roleRows?.some((r) => r.role === "administrador"))
    return json({ error: "Apenas administradores podem cobrar via SumUp." }, 403);

  const body = await req.json().catch(() => ({}));

  // Polling seguro: conferir status e baixar só se PAID confirmado.
  if (body.action === "status" && typeof body.checkoutId === "string") {
    const checkout = await fetchCheckout(body.checkoutId, apiKey);
    if (!checkout) return json({ error: "Cobrança não encontrada na SumUp." }, 404);
    const paid = isPaid(checkout.status);
    let settled = false;
    if (paid) {
      const receivableId = receivableIdFromReference(checkout.checkout_reference);
      if (receivableId) {
        const { error } = await admin.rpc("settle_receivable_and_cash", {
          p_receivable_id: receivableId,
          p_payment_method: "sumup",
        });
        settled = !error;
      }
    }
    return json({ status: checkout.status, paid, settled });
  }

  const receivableId = typeof body.receivableId === "string" ? body.receivableId : "";
  if (!receivableId) return json({ error: "Informe a conta a receber." }, 400);

  const { data: receivable, error: recError } = await admin
    .from("receivables")
    .select("id,amount,status,notes")
    .eq("id", receivableId)
    .single();
  if (recError || !receivable) return json({ error: "Conta a receber não encontrada." }, 404);
  if (receivable.status === "pago") return json({ error: "Esta cobrança já está paga." }, 409);
  const amount = Math.round(Number(receivable.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0)
    return json({ error: "Valor da cobrança inválido." }, 400);

  const meRes = await sumupFetch("/v0.1/me", apiKey);
  const me = (await meRes.json().catch(() => null)) as {
    merchant_profile?: { merchant_code?: string };
  } | null;
  const merchantCode = me?.merchant_profile?.merchant_code;
  if (!meRes.ok || !merchantCode)
    return json({ error: "Não foi possível ler a conta SumUp com a chave configurada." }, 502);

  const checkoutRes = await sumupFetch("/v0.1/checkouts", apiKey, {
    method: "POST",
    body: JSON.stringify({
      checkout_reference: `decode:${receivable.id}`,
      amount,
      currency: "BRL",
      merchant_code: merchantCode,
      description:
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim()
          : receivable.notes || "Cobrança Decode Analytics",
    }),
  });
  const checkout = (await checkoutRes.json().catch(() => null)) as Record<string, unknown> | null;
  if (!checkoutRes.ok || !checkout?.id)
    return json({ error: "A SumUp não criou a cobrança. Confira a chave e tente de novo." }, 502);

  return json({
    checkoutId: checkout.id,
    status: checkout.status ?? "PENDING",
    amount,
    // Hosted payment page pattern; client also offers copy/WhatsApp of the id.
    paymentUrl: `https://pay.sumup.com/b2c/${checkout.id}`,
  });
});
