// Integração SumUp — lógica pura (sem chave, sem rede).
// A chave SUMUP_API_KEY vive só no servidor (rota /api/billing na Vercel).
// Aqui ficam apenas regras testáveis: status pago, referência, mínimo,
// webhook e parsing da resposta da cobrança.

export const SUMUP_NOT_CONFIGURED = "SUMUP_NOT_CONFIGURED";

/** A SumUp não aceita pagamento abaixo de 1 unidade da moeda (R$ 1,00). */
export const SUMUP_MIN_AMOUNT = 1;

export const SUMUP_SETUP_STEPS = [
  "Na Vercel, abra o projeto do site → Settings → Environment Variables.",
  "Adicione SUMUP_API_KEY com a chave secreta da sua conta SumUp (nunca cole a chave no chat nem no site).",
  "Adicione também BILLING_WEBHOOK_SECRET (segredo da baixa automática) e faça um novo deploy para valer.",
  "Volte aqui e toque em Cobrar via SumUp de novo.",
] as const;

/** Só pago confirmado baixa a conta: PAID (checkout) ou SUCCESSFUL (transação). */
export function isSumUpPaid(status: unknown): boolean {
  if (typeof status !== "string") return false;
  const s = status.trim().toUpperCase();
  return s === "PAID" || s === "SUCCESSFUL";
}

function randomAttemptSuffix(): string {
  const bytes = new Uint8Array(4);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Referência única por tentativa: decode:<receivable_id>:<8 hex>.
 * A SumUp rejeita checkout_reference repetida, então cobrar de novo a mesma
 * conta precisa gerar referência nova — sem perder o vínculo com o recebível.
 */
export function sumUpReference(receivableId: string, attempt?: string): string {
  const suffix =
    attempt && /^[0-9a-f]{8}$/i.test(attempt) ? attempt.toLowerCase() : randomAttemptSuffix();
  return `decode:${receivableId}:${suffix}`;
}

export function receivableIdFromReference(reference: unknown): string | null {
  if (typeof reference !== "string") return null;
  // Aceita o formato novo (com sufixo da tentativa) e o antigo (sem sufixo),
  // para checkouts criados antes desta mudança ainda baixarem pelo webhook.
  const m = reference.trim().match(/^decode:([0-9a-fA-F-]{36})(?::[0-9a-fA-F]{8})?$/);
  return m ? m[1] : null;
}

export function validChargeAmount(amount: unknown): number | null {
  const n = typeof amount === "string" ? Number(amount.replace(",", ".")) : Number(amount);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n * 100) / 100;
  if (rounded < SUMUP_MIN_AMOUNT) return null;
  return rounded;
}

export type SumUpWebhook = { checkoutId: string; eventType: string };

/** Webhook inválido é rejeitado: precisa de id do checkout e tipo do evento. */
export function parseSumUpWebhook(payload: unknown): SumUpWebhook | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const id = typeof p.id === "string" ? p.id.trim() : "";
  const eventType = typeof p.event_type === "string" ? p.event_type.trim() : "";
  if (!id || !eventType) return null;
  return { checkoutId: id, eventType };
}

/**
 * Pix e cartão são fluxos separados na SumUp. Provado ao vivo em
 * 17/12/2026: o hosted checkout só mostra cartão/carteiras, mesmo criando
 * com payment_type "pix". Pix de verdade é o fluxo de artefato da
 * documentação APM: criar checkout sem hosted, consultar
 * GET /v0.1/checkouts/{id}/payment-methods e processar com
 * PUT /v0.1/checkouts/{id} payment_type "pix" ou "qr_code_pix", que
 * devolve artefatos (imagem do QR + copia-e-cola) para apresentar ao
 * pagador e aguardar o checkout completar (webhook/polling baixam).
 */
export type SumUpMethod = "pix" | "card";

export function parseSumUpMethod(value: unknown): SumUpMethod {
  return value === "card" ? "card" : "pix";
}

/** Métodos Pix da API APM da SumUp. */
export type SumUpPixMethod = "pix" | "qr_code_pix";

/**
 * Escolhe o método Pix disponível para a conta neste checkout.
 * Preferência: "pix" primeiro — cai direto na conta SumUp do lojista,
 * sem a taxa do repasse; "qr_code_pix" é o reserva (repasse normal,
 * com taxa). Nenhum dos dois na lista = Pix não habilitado na conta.
 */
export function availablePixMethod(payload: unknown): SumUpPixMethod | null {
  const items =
    payload && typeof payload === "object" ? (payload as { items?: unknown }).items : null;
  if (!Array.isArray(items)) return null;
  const ids = new Set(
    items
      .map((item) => (item && typeof item === "object" ? (item as { id?: unknown }).id : null))
      .filter((id): id is string => typeof id === "string"),
  );
  if (ids.has("pix")) return "pix";
  if (ids.has("qr_code_pix")) return "qr_code_pix";
  return null;
}

export type SumUpPixArtifact = {
  copyPaste: string;
  qrImageUrl: string | null;
  validUntil: string | null;
};

type Artefact = {
  name?: unknown;
  content_type?: unknown;
  content?: unknown;
  location?: unknown;
};

/**
 * Extrai o artefato Pix da resposta do processamento. Formato da
 * documentação: { pix|qr_code_pix: { artefacts: [
 *   { name: "barcode", content_type: "image/jpeg", location: url },
 *   { name: "code", content_type: "text/plain", content: "<copia-e-cola>" },
 * ] } } — mas a resposta real pode aninhar isso (next_step etc.), então
 * a busca é recursiva por qualquer lista "artefacts" com código Pix.
 * A imagem em api.sumup.com pode exigir autenticação; o copia-e-cola é
 * a fonte confiável (o frontend gera o QR a partir dele).
 */
export function parsePixArtifact(payload: unknown): SumUpPixArtifact | null {
  let copyPaste = "";
  let qrImageUrl: string | null = null;
  let validUntil: string | null = null;

  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 6) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    const record = node as Record<string, unknown>;
    if (typeof record.valid_until === "string" && record.valid_until.trim()) {
      validUntil = record.valid_until.trim();
    }
    const artefacts = record.artefacts;
    if (Array.isArray(artefacts)) {
      for (const raw of artefacts as Artefact[]) {
        if (!raw || typeof raw !== "object") continue;
        const content = typeof raw.content === "string" ? raw.content.trim() : "";
        const location = typeof raw.location === "string" ? raw.location.trim() : "";
        const contentType = typeof raw.content_type === "string" ? raw.content_type : "";
        if (content && (raw.name === "code" || contentType.startsWith("text/"))) {
          if (!copyPaste) copyPaste = content;
        } else if (location && contentType.startsWith("image/")) {
          if (!qrImageUrl) qrImageUrl = location;
        }
      }
    }
    for (const value of Object.values(record)) visit(value, depth + 1);
  };
  visit(payload, 0);

  if (!copyPaste) return null;
  return { copyPaste, qrImageUrl, validUntil };
}

export function buildCheckoutPayload(input: {
  method?: SumUpMethod;
  receivableId: string;
  amount: number;
  merchantCode: string;
  description?: string;
  attempt?: string;
  /** Webhook da SumUp (POST de mudança de status) — NÃO é a URL do navegador. */
  returnUrl?: string;
  /** Para onde o pagador volta depois do pagamento/3DS. */
  redirectUrl?: string;
}) {
  return {
    checkout_reference: sumUpReference(input.receivableId, input.attempt),
    amount: input.amount,
    currency: "BRL",
    merchant_code: input.merchantCode,
    description: input.description?.trim() || "Cobrança Decode Analytics",
    // Cartão usa o hosted checkout (link). Pix NÃO: hosted só mostra
    // cartão/carteiras; Pix é artefato processado via API (ver acima),
    // então o checkout nasce sem hosted e sem payment_type na criação.
    ...(input.method === "pix" ? {} : { hosted_checkout: { enabled: true } }),
    ...(input.returnUrl ? { return_url: input.returnUrl } : {}),
    ...(input.redirectUrl ? { redirect_url: input.redirectUrl } : {}),
  };
}

export type EdgeFunctionPayload = {
  code?: string;
  error?: string;
  /** Detalhe sanitizado do servidor (ex.: código SQL da baixa). */
  detail?: string | null;
  upstream_status?: number;
  paymentUrl?: string;
  checkoutId?: string;
  status?: string;
  paid?: boolean;
  settled?: boolean;
  /** Pix SumUp (artefato): copia-e-cola é a fonte do QR no frontend. */
  pixCopyPaste?: string;
  pixQrImageUrl?: string | null;
  pixMethod?: SumUpPixMethod;
  pixValidUntil?: string | null;
};

/**
 * O supabase-js devolve `data: null` quando a Edge Function responde erro;
 * o corpo JSON (com `code`) fica em `error.context`. Sem ler daqui, todo
 * erro vira genérico e o SUMUP_NOT_CONFIGURED nunca aparece na tela.
 */
export async function edgeFunctionPayload(
  data: unknown,
  error: unknown,
): Promise<EdgeFunctionPayload> {
  if (data && typeof data === "object") return data as EdgeFunctionPayload;
  const context = (error as { context?: unknown } | null)?.context;
  if (context && typeof context === "object") {
    const response = context as { clone?: () => unknown; json?: () => Promise<unknown> };
    try {
      const readable =
        typeof response.clone === "function"
          ? (response.clone() as { json?: () => Promise<unknown> })
          : response;
      const body = await readable.json?.();
      if (body && typeof body === "object") return body as EdgeFunctionPayload;
    } catch {
      // Corpo não-JSON: segue para o erro genérico do chamador.
    }
  }
  return {};
}

/**
 * Chama a rota de cobrança na Vercel (/api/billing/*) com o access_token da
 * sessão Supabase. O corpo JSON volta sempre como payload — inclusive em
 * erro HTTP, para o `code` (ex.: SUMUP_NOT_CONFIGURED) chegar na tela em
 * vez de virar erro genérico. Rede fora do ar = payload vazio + ok false.
 */
export async function fetchBillingCharge(
  path: string,
  body: Record<string, unknown>,
  accessToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; payload: EdgeFunctionPayload }> {
  try {
    const res = await fetchFn(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as EdgeFunctionPayload;
    return { ok: res.ok, payload: payload && typeof payload === "object" ? payload : {} };
  } catch {
    return { ok: false, payload: {} };
  }
}

/** Mensagem de erro com o código, para saber o que a SumUp recusou. */
export function describeEdgeError(payload: EdgeFunctionPayload, fallback: string): string {
  const base = payload.error?.trim() || fallback;
  const details = [
    payload.code ? `código: ${payload.code}` : "",
    payload.detail ? `detalhe: ${payload.detail}` : "",
    payload.upstream_status ? `provedor HTTP ${payload.upstream_status}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return details ? `${base} (${details})` : base;
}
