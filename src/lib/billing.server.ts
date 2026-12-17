// Cobrança SumUp/Stripe no servidor da Vercel (rotas /api/billing/*).
// Migrou das Edge Functions do Supabase/Lovable, que nunca foram deployadas
// (404) e não têm botão de deploy sem créditos do Lovable. Segredos vivem
// só nas variáveis de ambiente do projeto na Vercel, lidos dentro dos
// handlers — nunca no frontend nem no repo. Não há service_role aqui:
// checkout roda com a sessão do administrador (RLS) e webhook baixa via
// RPC com segredo compartilhado (hash no banco, ver migration
// 20261216235900_billing_webhook_secret.sql).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function billingJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store, max-age=0",
    },
  });
}

export function siteUrl(): string {
  return (process.env.SITE_URL || "https://decodeanalyticsdev.vercel.app").replace(/\/$/, "");
}

type SupabaseEnv = { url: string; publishableKey: string };

function supabaseEnv(): SupabaseEnv | null {
  const url = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

const NO_SESSION = {
  auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
} as const;

/** Client anon sem sessão: webhook baixa só via RPC com segredo. */
export function anonSupabaseClient(): SupabaseClient | null {
  const env = supabaseEnv();
  if (!env) return null;
  return createClient(env.url, env.publishableKey, NO_SESSION);
}

export type AdminGate =
  { ok: true; client: SupabaseClient; userId: string } | { ok: false; response: Response };

/**
 * Admin only, com a sessão do chamador: valida o JWT, resolve o papel em
 * public.user_roles (RLS deixa ler os próprios) e devolve o client do
 * chamador para leituras/baixa sob RLS — sem service_role.
 */
export async function requireBillingAdmin(
  request: Request,
  forbiddenMessage: string,
): Promise<AdminGate> {
  const env = supabaseEnv();
  if (!env)
    return {
      ok: false,
      response: billingJson(
        { code: "SERVER_NOT_CONFIGURED", error: "Servidor sem Supabase configurado." },
        500,
      ),
    };

  const token = request.headers.get("Authorization") ?? "";
  const client = createClient(env.url, env.publishableKey, {
    ...NO_SESSION,
    global: { headers: { Authorization: token } },
  });
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user)
    return {
      ok: false,
      response: billingJson({ code: "UNAUTHORIZED", error: "Sessão inválida." }, 401),
    };

  const { data: roleRows, error: roleError } = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", authData.user.id);
  if (roleError) {
    console.error(`[billing] role lookup failed code=${roleError.code ?? "unknown"}`);
    return {
      ok: false,
      response: billingJson(
        { code: "ROLE_LOOKUP_FAILED", error: "Não foi possível conferir sua permissão." },
        500,
      ),
    };
  }
  if (!roleRows?.some((r) => r.role === "administrador"))
    return {
      ok: false,
      response: billingJson({ code: "FORBIDDEN", error: forbiddenMessage }, 403),
    };

  return { ok: true, client, userId: authData.user.id };
}

export type ReceivableRow = {
  id: string;
  amount: number | string;
  status: string;
  notes: string | null;
  order_id: string | null;
  orders: { production_status?: string } | null;
};

/** Lê a conta a receber com o client do chamador (admin enxerga via RLS). */
export async function loadReceivable(
  client: SupabaseClient,
  receivableId: string,
): Promise<ReceivableRow | null> {
  const { data, error } = await client
    .from("receivables")
    .select("id,amount,status,notes,order_id,orders(production_status)")
    .eq("id", receivableId)
    .single();
  if (error || !data) return null;
  return data as unknown as ReceivableRow;
}

type SettleRpc = (
  fn: "settle_receivable_and_cash",
  args: {
    p_receivable_id: string;
    p_payment_method: string;
    p_webhook_secret?: string;
  },
) => Promise<{ error: { code?: string; message?: string } | null }>;

/**
 * Detalhe sanitizado do erro de baixa para a tela/log: código SQL +
 * mensagem curta do banco (sem segredo, sem corpo upstream). Foi a
 * falta disso que escondeu o 42703 da coluna cash_entries.box
 * (17/12/2026) atrás de um SETTLE_FAILED genérico.
 */
export function settleErrorDetail(
  error: { code?: string; message?: string } | null,
): string | null {
  if (!error) return null;
  const code = /^[A-Za-z0-9_]{1,32}$/.test(error.code ?? "") ? error.code : null;
  const message = (error.message ?? "")
    .replace(/[^\p{L}\p{N} .,:;()/_-]/gu, "")
    .trim()
    .slice(0, 160);
  const detail = [code, message].filter(Boolean).join(": ");
  return detail || null;
}

/** Baixa no polling: admin logado passa no guarda da RPC. */
export async function settleAsAdmin(
  client: SupabaseClient,
  receivableId: string,
  paymentMethod: string,
): Promise<{ code?: string; message?: string } | null> {
  // rpc precisa do bind: sem ele, o supabase-js perde o `this` e quebra
  // com "Cannot read properties of undefined (reading 'rest')" — foi o
  // que impediu a baixa do primeiro Pix SumUp pago (17/12/2026).
  const rpc = client.rpc.bind(client) as unknown as SettleRpc;
  try {
    const { error } = await rpc("settle_receivable_and_cash", {
      p_receivable_id: receivableId,
      p_payment_method: paymentMethod,
    });
    return error;
  } catch {
    return { code: "SETTLE_EXCEPTION", message: "Exceção ao baixar a cobrança." };
  }
}

/**
 * Baixa no webhook (sem JWT): RPC com o segredo compartilhado da env da
 * Vercel; o banco só guarda o sha256 dele. Segredo ausente = não baixa.
 */
export async function settleAsWebhook(
  receivableId: string,
  paymentMethod: string,
): Promise<{ ok: true } | { ok: false; status: number; body: Record<string, unknown> }> {
  const secret = process.env.BILLING_WEBHOOK_SECRET;
  if (!secret)
    return {
      ok: false,
      status: 503,
      body: { code: "BILLING_NOT_CONFIGURED", error: "Baixa automática não configurada." },
    };
  const client = anonSupabaseClient();
  if (!client)
    return {
      ok: false,
      status: 500,
      body: { code: "SERVER_NOT_CONFIGURED", error: "Servidor sem Supabase configurado." },
    };
  const rpc = client.rpc.bind(client) as unknown as SettleRpc;
  let error: { code?: string; message?: string } | null;
  try {
    ({ error } = await rpc("settle_receivable_and_cash", {
      p_receivable_id: receivableId,
      p_payment_method: paymentMethod,
      p_webhook_secret: secret,
    }));
  } catch {
    error = { code: "SETTLE_EXCEPTION", message: "Exceção ao baixar a cobrança." };
  }
  if (error) {
    console.error(
      `[billing-webhook] settle failed method=${paymentMethod} code=${error.code ?? "unknown"}`,
    );
    // Cobrança/OS cancelada não se resolve com retry do provedor: 200 para
    // encerrar as tentativas; o dinheiro entrou, mas a conta está cancelada
    // no sistema e fica para conferência manual.
    if (/cancelad/i.test(error.message ?? ""))
      return { ok: false, status: 200, body: { settled: false, code: "RECEIVABLE_CANCELLED" } };
    return {
      ok: false,
      status: 500,
      body: {
        code: "SETTLE_FAILED",
        error: "Falha ao baixar a cobrança.",
        detail: settleErrorDetail(error),
      },
    };
  }
  return { ok: true };
}

export type ChargeRecord = {
  provider: "sumup" | "stripe";
  method: string;
  checkoutId: string;
  url?: string | null;
  pixCode?: string | null;
  status?: string | null;
  expiresAt?: string | null;
};

/**
 * Persiste a cobrança gerada no recebível (link/QR reabríveis na tela de
 * Pagamentos). Nunca guarda segredo. Best-effort: falhar aqui não invalida
 * a cobrança já criada no provedor — só perde o atalho de reabrir.
 */
export async function saveChargeRecord(
  client: SupabaseClient,
  receivableId: string,
  charge: ChargeRecord,
): Promise<void> {
  const { error } = await client
    .from("receivables")
    .update({
      charge_provider: charge.provider,
      charge_method: charge.method,
      charge_checkout_id: charge.checkoutId,
      charge_url: charge.url ?? null,
      charge_pix_code: charge.pixCode ?? null,
      charge_status: charge.status ?? "pendente",
      charge_created_at: new Date().toISOString(),
      charge_expires_at: charge.expiresAt ?? null,
    } as never)
    .eq("id", receivableId);
  if (error) console.error(`[billing] save charge failed code=${error.code ?? "unknown"}`);
}

/** Só https sem credenciais embutidas pode ser destino pós-pagamento. */
export function validRedirectUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- SumUp ---

export async function sumupFetch(path: string, apiKey: string, init?: RequestInit) {
  return fetch(`https://api.sumup.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

/**
 * Extrai só o código de erro da SumUp, sanitizado. O corpo upstream inteiro
 * nunca vai para o cliente nem para o log (pode trazer dado da conta);
 * code + upstream_status bastam para diagnosticar.
 */
export function sanitizedUpstreamCode(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const errors = b.errors as Record<string, unknown> | undefined;
  const candidates = [b.error_code, b.code, errors?.type, b.error];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate.trim())) {
      return candidate.trim();
    }
  }
  return null;
}

export type UpstreamFailure = { code: string; upstream_status: number };

/** Loga e devolve a falha upstream só com code/status sanitizados. */
export function upstreamFailure(where: string, status: number, body: unknown): UpstreamFailure {
  const failure: UpstreamFailure = {
    code: sanitizedUpstreamCode(body) ?? "SUMUP_UPSTREAM_ERROR",
    upstream_status: status,
  };
  console.error(`[sumup] ${where} upstream_status=${failure.upstream_status} code=${failure.code}`);
  return failure;
}

export type CheckoutFetchResult =
  { ok: true; checkout: Record<string, unknown> } | { ok: false; failure: UpstreamFailure };

/** Verify a checkout directly with SumUp (never trust webhook payloads). */
export async function fetchSumUpCheckout(
  checkoutId: string,
  apiKey: string,
): Promise<CheckoutFetchResult> {
  let res: Response;
  try {
    res = await sumupFetch(`/v0.1/checkouts/${encodeURIComponent(checkoutId)}`, apiKey);
  } catch {
    return { ok: false, failure: upstreamFailure("fetch-checkout network", 0, null) };
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !body) {
    return { ok: false, failure: upstreamFailure("fetch-checkout", res.status, body) };
  }
  return { ok: true, checkout: body };
}

// --------------------------------------------------------------- Stripe ---

export async function stripeFetch(
  path: string,
  secretKey: string,
  init?: { method?: string; form?: URLSearchParams; idempotencyKey?: string },
) {
  return fetch(`https://api.stripe.com${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(init?.form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(init?.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
    },
    body: init?.form?.toString(),
  });
}

/** Re-fetch a Checkout Session directly from Stripe (never trust payloads). */
export async function fetchStripeSession(sessionId: string, secretKey: string) {
  const res = await stripeFetch(
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    secretKey,
  );
  if (!res.ok) return null;
  return (await res.json().catch(() => null)) as Record<string, unknown> | null;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Verify a Stripe webhook signature (HMAC-SHA256 over `${t}.${payload}`,
 * 5-minute tolerance), per Stripe's documented scheme.
 */
export async function verifyStripeSignature(
  payload: string,
  signatureHeader: string | null,
  webhookSecret: string,
  nowSeconds: number = Date.now() / 1000,
): Promise<boolean> {
  if (!signatureHeader) return false;
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const [key, value] = part.split("=", 2);
    if (key?.trim() === "t") timestamp = value?.trim() ?? "";
    if (key?.trim() === "v1" && value) signatures.push(value.trim());
  }
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - ts) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(webhookSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${payload}`),
  );
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return signatures.some((sig) => timingSafeEqual(sig, expected));
}
