import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  cors,
  fetchSession,
  isPaid,
  json,
  validReceivableId,
  verifyStripeSignature,
} from "../_shared/stripe.ts";

// Stripe webhook: signature is verified first, then the session is re-fetched
// from Stripe. Settlement only on confirmed paid.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  const secretKey = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secretKey || !webhookSecret) return json({ code: "STRIPE_NOT_CONFIGURED" }, 503);
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return json({ error: "Função sem chave administrativa." }, 500);

  const rawBody = await req.text();
  const signatureOk = await verifyStripeSignature(
    rawBody,
    req.headers.get("stripe-signature"),
    webhookSecret,
  );
  if (!signatureOk) return json({ error: "Assinatura inválida." }, 400);

  const event = JSON.parse(rawBody) as Record<string, unknown>;
  const type = typeof event.type === "string" ? event.type : "";
  if (type !== "checkout.session.completed" && type !== "checkout.session.async_payment_succeeded")
    return json({ received: true, settled: false });

  const data = event.data as Record<string, unknown> | undefined;
  const obj = data?.object as Record<string, unknown> | undefined;
  const sessionId = typeof obj?.id === "string" ? obj.id : "";
  if (!sessionId) return json({ error: "Evento sem sessão." }, 400);

  const session = await fetchSession(sessionId, secretKey);
  if (!session) return json({ error: "Sessão não encontrada na Stripe." }, 404);
  if (!isPaid(session)) return json({ received: true, settled: false });

  const metadata = session.metadata as Record<string, unknown> | undefined;
  const receivableId =
    validReceivableId(metadata?.receivable_id) ?? validReceivableId(session.client_reference_id);
  if (!receivableId) return json({ error: "Referência desconhecida." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
  const { error } = await admin.rpc("settle_receivable_and_cash", {
    p_receivable_id: receivableId,
    p_payment_method: "stripe",
  });
  if (error) return json({ error: "Falha ao baixar a cobrança." }, 500);
  return json({ received: true, settled: true });
});
