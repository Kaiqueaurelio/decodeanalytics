import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cors, fetchCheckout, isPaid, json, receivableIdFromReference } from "../_shared/sumup.ts";

// SumUp webhook: payload is never trusted. We re-fetch the checkout with the
// server key and settle only on confirmed PAID/SUCCESSFUL.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  const payload = await req.json().catch(() => null);
  const checkoutId = payload && typeof payload.id === "string" ? payload.id.trim() : "";
  const eventType =
    payload && typeof payload.event_type === "string" ? payload.event_type.trim() : "";
  if (!checkoutId || !eventType) return json({ error: "Webhook inválido." }, 400);

  const apiKey = Deno.env.get("SUMUP_API_KEY");
  if (!apiKey) return json({ code: "SUMUP_NOT_CONFIGURED" }, 503);
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return json({ error: "Função sem chave administrativa." }, 500);

  const checkout = await fetchCheckout(checkoutId, apiKey);
  if (!checkout) return json({ error: "Cobrança não encontrada na SumUp." }, 404);
  if (!isPaid(checkout.status)) return json({ status: checkout.status, settled: false });

  const receivableId = receivableIdFromReference(checkout.checkout_reference);
  if (!receivableId) return json({ error: "Referência desconhecida." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const { error } = await admin.rpc("settle_receivable_and_cash", {
    p_receivable_id: receivableId,
    p_payment_method: "sumup",
  });
  if (error) return json({ error: "Falha ao baixar a cobrança." }, 500);
  return json({ status: checkout.status, settled: true });
});
