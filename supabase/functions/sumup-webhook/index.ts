import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cors, fetchCheckout, isPaid, json, receivableIdFromReference } from "../_shared/sumup.ts";

// SumUp webhook (return_url do checkout): chamado sem JWT — verify_jwt=false
// no config.toml. O payload nunca é confiável: reconsultamos o checkout na
// SumUp com a chave do servidor e só baixamos com PAID/SUCCESSFUL confirmado.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST")
    return json({ code: "METHOD_NOT_ALLOWED", error: "Método não permitido" }, 405);

  const payload = await req.json().catch(() => null);
  const checkoutId = payload && typeof payload.id === "string" ? payload.id.trim() : "";
  const eventType =
    payload && typeof payload.event_type === "string" ? payload.event_type.trim() : "";
  if (!checkoutId || !eventType)
    return json({ code: "INVALID_WEBHOOK", error: "Webhook inválido." }, 400);

  const apiKey = Deno.env.get("SUMUP_API_KEY");
  if (!apiKey) return json({ code: "SUMUP_NOT_CONFIGURED" }, 503);
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey)
    return json({ code: "SERVER_NOT_CONFIGURED", error: "Função sem chave administrativa." }, 500);

  const result = await fetchCheckout(checkoutId, apiKey);
  if (!result.ok) return json({ ...result.failure, settled: false }, 502);
  const checkout = result.checkout;
  if (!isPaid(checkout.status)) return json({ status: checkout.status, settled: false });

  const receivableId = receivableIdFromReference(checkout.checkout_reference);
  if (!receivableId)
    return json({ code: "UNKNOWN_REFERENCE", error: "Referência desconhecida." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const { error } = await admin.rpc("settle_receivable_and_cash", {
    p_receivable_id: receivableId,
    p_payment_method: "sumup",
  });
  if (error) {
    console.error(`[sumup-webhook] settle failed code=${error.code ?? "unknown"}`);
    // Cobrança/OS cancelada não vai se resolver com retry da SumUp: responde
    // 200 para encerrar as tentativas e deixa o caso para conferência manual
    // (o dinheiro entrou na SumUp, mas a conta está cancelada no sistema).
    if (/cancelad/i.test(error.message ?? "")) {
      return json({ status: checkout.status, settled: false, code: "RECEIVABLE_CANCELLED" });
    }
    return json({ code: "SETTLE_FAILED", error: "Falha ao baixar a cobrança." }, 500);
  }
  return json({ status: checkout.status, settled: true });
});
