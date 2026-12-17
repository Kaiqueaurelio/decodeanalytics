import { describe, expect, it } from "vitest";
import {
  paidAmountMatches,
  receivableCents,
  sanitizedUpstreamCode,
  stripePaidCents,
  sumupPaidCents,
  settleAsAdmin,
  settleErrorDetail,
  validRedirectUrl,
  verifyStripeSignature,
} from "./billing.server";

// Segredo falso e curto, só para assinar o payload de teste.
const WHSEC = "whsec_teste";

async function sign(payload: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(WHSEC),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${payload}`),
  );
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("billing (servidor Vercel)", () => {
  it("assinatura Stripe válida aceita, adulterada/expirada rejeitada", async () => {
    const payload = JSON.stringify({ type: "checkout.session.completed" });
    const ts = 1_800_000_000;
    const header = `t=${ts},v1=${await sign(payload, ts)}`;
    await expect(verifyStripeSignature(payload, header, WHSEC, ts)).resolves.toBe(true);
    await expect(verifyStripeSignature(`${payload} `, header, WHSEC, ts)).resolves.toBe(false);
    await expect(verifyStripeSignature(payload, header, WHSEC, ts + 301)).resolves.toBe(false);
    await expect(verifyStripeSignature(payload, null, WHSEC, ts)).resolves.toBe(false);
    await expect(verifyStripeSignature(payload, "t=abc,v1=00", WHSEC, ts)).resolves.toBe(false);
  });

  it("código upstream da SumUp sai sanitizado, sem vazar corpo", () => {
    expect(sanitizedUpstreamCode({ error_code: "INVALID_AMOUNT" })).toBe("INVALID_AMOUNT");
    expect(sanitizedUpstreamCode({ errors: { type: "not_found" } })).toBe("not_found");
    expect(sanitizedUpstreamCode({ error: "mensagem com espaços e dados da conta" })).toBeNull();
    expect(sanitizedUpstreamCode(null)).toBeNull();
    expect(sanitizedUpstreamCode("texto")).toBeNull();
  });

  it("redirect pós-pagamento só https sem credenciais", () => {
    expect(validRedirectUrl("https://decodeanalyticsdev.vercel.app/receivables")).toBe(
      "https://decodeanalyticsdev.vercel.app/receivables",
    );
    expect(validRedirectUrl("http://exemplo.com")).toBeNull();
    expect(validRedirectUrl("https://user:pass@exemplo.com")).toBeNull();
    expect(validRedirectUrl("não é url")).toBeNull();
    expect(validRedirectUrl(undefined)).toBeNull();
  });
});

describe("settleErrorDetail", () => {
  it("mostra código SQL e mensagem curta, sem caracteres estranhos", () => {
    expect(
      settleErrorDetail({ code: "42703", message: 'column "box" of relation "cash_entries" does not exist' }),
    ).toBe("42703: column box of relation cash_entries does not exist");
    expect(settleErrorDetail(null)).toBeNull();
    expect(settleErrorDetail({})).toBeNull();
  });
});

describe("settleAsAdmin", () => {
  it("chama rpc com o client como this (regressão 'rest' undefined)", async () => {
    const fakeClient = {
      rest: { marker: true },
      rpc(this: { rest?: unknown }, fn: string, args: Record<string, unknown>) {
        if (!this?.rest) throw new TypeError("Cannot read properties of undefined (reading 'rest')");
        expect(fn).toBe("settle_receivable_and_cash");
        expect(args.p_payment_method).toBe("sumup");
        return Promise.resolve({ error: null });
      },
    };
    await expect(
      settleAsAdmin(fakeClient as never, "00000000-0000-0000-0000-000000000001", "sumup"),
    ).resolves.toBeNull();
  });
});

describe("valor pago x valor da conta (furo do preço no navegador)", () => {
  it("Stripe: só BRL e centavos inteiros", () => {
    expect(stripePaidCents({ currency: "brl", amount_total: 3700 })).toBe(3700);
    expect(stripePaidCents({ currency: "usd", amount_total: 3700 })).toBeNull();
    expect(stripePaidCents({ currency: "brl", amount_total: 37.5 })).toBeNull();
    expect(stripePaidCents({ currency: "brl" })).toBeNull();
    expect(stripePaidCents(null)).toBeNull();
  });
  it("SumUp: só BRL, reais viram centavos", () => {
    expect(sumupPaidCents({ currency: "BRL", amount: 37 })).toBe(3700);
    expect(sumupPaidCents({ currency: "EUR", amount: 37 })).toBeNull();
    expect(sumupPaidCents({ currency: "BRL", amount: "abc" })).toBeNull();
  });
  it("baixa só com igualdade exata; adulterar pra R$ 1 não baixa R$ 37", () => {
    expect(paidAmountMatches(3700, receivableCents(37))).toBe(true);
    expect(paidAmountMatches(100, receivableCents(37))).toBe(false);
    expect(paidAmountMatches(null, 3700)).toBe(false);
    expect(paidAmountMatches(3700, null)).toBe(false);
    expect(receivableCents("37,00")).toBe(3700);
    expect(receivableCents(0)).toBeNull();
  });
});
