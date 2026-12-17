import { describe, expect, it } from "vitest";
import {
  availablePixMethod,
  buildCheckoutPayload,
  parsePixArtifact,
  parseSumUpMethod,
  describeEdgeError,
  edgeFunctionPayload,
  fetchBillingCharge,
  isSumUpPaid,
  parseSumUpWebhook,
  receivableIdFromReference,
  SUMUP_MIN_AMOUNT,
  sumUpReference,
  validChargeAmount,
} from "./sumup";

const ID = "123e4567-e89b-12d3-a456-426614174000";

describe("sumup", () => {
  it("só PAID/SUCCESSFUL é pago confirmado", () => {
    expect(isSumUpPaid("PAID")).toBe(true);
    expect(isSumUpPaid("SUCCESSFUL")).toBe(true);
    expect(isSumUpPaid("PENDING")).toBe(false);
    expect(isSumUpPaid("FAILED")).toBe(false);
    expect(isSumUpPaid(undefined)).toBe(false);
  });

  it("referência única por tentativa, ida e volta", () => {
    expect(sumUpReference(ID, "a1b2c3d4")).toBe(`decode:${ID}:a1b2c3d4`);
    expect(receivableIdFromReference(sumUpReference(ID, "a1b2c3d4"))).toBe(ID);
    // Duas tentativas da mesma conta não repetem a referência.
    expect(sumUpReference(ID)).not.toBe(sumUpReference(ID));
    expect(sumUpReference(ID)).toMatch(new RegExp(`^decode:${ID}:[0-9a-f]{8}$`));
    // Formato antigo (sem sufixo) continua baixável pelo webhook.
    expect(receivableIdFromReference(`decode:${ID}`)).toBe(ID);
    expect(receivableIdFromReference(`decode:${ID}:xyz`)).toBeNull();
    expect(receivableIdFromReference("outra:coisa")).toBeNull();
    expect(receivableIdFromReference(42)).toBeNull();
  });

  it("valor abaixo do mínimo da SumUp rejeitado", () => {
    expect(validChargeAmount(37)).toBe(37);
    expect(validChargeAmount("12,50")).toBe(12.5);
    expect(validChargeAmount(SUMUP_MIN_AMOUNT)).toBe(1);
    expect(validChargeAmount(0.99)).toBeNull();
    expect(validChargeAmount(0.5)).toBeNull();
    expect(validChargeAmount(0)).toBeNull();
    expect(validChargeAmount(-5)).toBeNull();
    expect(validChargeAmount("abc")).toBeNull();
  });

  it("webhook inválido rejeitado, válido aceito", () => {
    expect(parseSumUpWebhook(null)).toBeNull();
    expect(parseSumUpWebhook({})).toBeNull();
    expect(parseSumUpWebhook({ id: "x" })).toBeNull();
    expect(parseSumUpWebhook({ id: "chk_1", event_type: "CHECKOUT_STATUS_CHANGED" })).toEqual({
      checkoutId: "chk_1",
      eventType: "CHECKOUT_STATUS_CHANGED",
    });
  });

  it("payload hosted checkout com return_url (webhook) e redirect_url", () => {
    const payload = buildCheckoutPayload({
      receivableId: ID,
      amount: 80,
      merchantCode: "M123",
      attempt: "deadbeef",
      returnUrl: "https://exemplo.supabase.co/functions/v1/sumup-webhook",
      redirectUrl: "https://decodeanalyticsdev.vercel.app/receivables",
    });
    expect(payload).toMatchObject({
      checkout_reference: `decode:${ID}:deadbeef`,
      amount: 80,
      currency: "BRL",
      merchant_code: "M123",
      hosted_checkout: { enabled: true },
      return_url: "https://exemplo.supabase.co/functions/v1/sumup-webhook",
      redirect_url: "https://decodeanalyticsdev.vercel.app/receivables",
    });
  });

  it("Pix nasce sem hosted/payment_type (artefato); cartão leva hosted", () => {
    const base = { receivableId: ID, amount: 1, merchantCode: "M123", attempt: "deadbeef" };
    const pix = buildCheckoutPayload({ ...base, method: "pix" });
    expect(pix).not.toHaveProperty("hosted_checkout");
    expect(pix).not.toHaveProperty("payment_type");
    expect(buildCheckoutPayload({ ...base, method: "card" })).toMatchObject({
      hosted_checkout: { enabled: true },
    });
    expect(parseSumUpMethod("card")).toBe("card");
    expect(parseSumUpMethod("pix")).toBe("pix");
    expect(parseSumUpMethod(undefined)).toBe("pix");
    expect(parseSumUpMethod("outro")).toBe("pix");
  });

  it("método Pix disponível: prefere pix, reserva qr_code_pix, senão null", () => {
    const items = (...ids: string[]) => ({ items: ids.map((id) => ({ id, name: id })) });
    expect(availablePixMethod(items("card", "pix", "qr_code_pix"))).toBe("pix");
    expect(availablePixMethod(items("card", "qr_code_pix"))).toBe("qr_code_pix");
    expect(availablePixMethod(items("card", "apple_pay"))).toBeNull();
    expect(availablePixMethod({})).toBeNull();
    expect(availablePixMethod(null)).toBeNull();
  });

  it("artefato Pix: extrai copia-e-cola, imagem e validade (aninhado ou não)", () => {
    const artefacts = [
      {
        name: "barcode",
        content_type: "image/jpeg",
        location: "https://api.sumup.com/v0.1/artefacts/abc/content",
      },
      { name: "code", content_type: "text/plain", content: "00020126pix-copia-e-cola" },
    ];
    expect(parsePixArtifact({ pix: { artefacts } })).toEqual({
      copyPaste: "00020126pix-copia-e-cola",
      qrImageUrl: "https://api.sumup.com/v0.1/artefacts/abc/content",
      validUntil: null,
    });
    expect(
      parsePixArtifact({
        status: "PENDING",
        next_step: { payload: { qr_code_pix: { valid_until: "2026-12-17T13:00:00Z", artefacts } } },
      }),
    ).toMatchObject({ copyPaste: "00020126pix-copia-e-cola", validUntil: "2026-12-17T13:00:00Z" });
    expect(parsePixArtifact({ status: "PENDING" })).toBeNull();
    expect(parsePixArtifact(null)).toBeNull();
  });

  it("erro da Edge Function é lido de error.context.json", async () => {
    const context = new Response(
      JSON.stringify({ code: "SUMUP_NOT_CONFIGURED", error: "sem chave" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
    await expect(edgeFunctionPayload(null, { context })).resolves.toEqual({
      code: "SUMUP_NOT_CONFIGURED",
      error: "sem chave",
    });
    await expect(edgeFunctionPayload({ paymentUrl: "https://pay" }, null)).resolves.toEqual({
      paymentUrl: "https://pay",
    });
    await expect(edgeFunctionPayload(null, new Error("rede"))).resolves.toEqual({});
  });

  it("mensagem de erro exibe código e status upstream", () => {
    expect(
      describeEdgeError(
        { code: "INVALID_AMOUNT", error: "A SumUp recusou.", upstream_status: 400 },
        "falhou",
      ),
    ).toBe("A SumUp recusou. (código: INVALID_AMOUNT · provedor HTTP 400)");
    expect(describeEdgeError({}, "falhou")).toBe("falhou");
  });
});

describe("fetchBillingCharge (rotas /api/billing na Vercel)", () => {
  it("manda Bearer da sessão e devolve payload mesmo em erro HTTP", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ code: "SUMUP_NOT_CONFIGURED", error: "sem chave" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;
    const { ok, payload } = await fetchBillingCharge(
      "/api/billing/sumup-checkout",
      { receivableId: ID },
      "token-da-sessao",
      fakeFetch,
    );
    expect(ok).toBe(false);
    expect(payload.code).toBe("SUMUP_NOT_CONFIGURED");
    expect(calls[0]?.url).toBe("/api/billing/sumup-checkout");
    expect((calls[0]?.init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer token-da-sessao",
    );
  });

  it("sucesso devolve paymentUrl; rede fora do ar vira payload vazio", async () => {
    const okFetch = (async () =>
      new Response(JSON.stringify({ paymentUrl: "https://pay" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    await expect(
      fetchBillingCharge("/api/billing/stripe-checkout", {}, "t", okFetch),
    ).resolves.toEqual({ ok: true, payload: { paymentUrl: "https://pay" } });

    const downFetch = (async () => {
      throw new Error("rede");
    }) as typeof fetch;
    await expect(
      fetchBillingCharge("/api/billing/stripe-checkout", {}, "t", downFetch),
    ).resolves.toEqual({ ok: false, payload: {} });
  });
});
