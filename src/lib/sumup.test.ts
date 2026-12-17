import { describe, expect, it } from "vitest";
import {
  buildCheckoutPayload,
  isSumUpPaid,
  parseSumUpWebhook,
  receivableIdFromReference,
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

  it("referência ida e volta", () => {
    expect(receivableIdFromReference(sumUpReference(ID))).toBe(ID);
    expect(receivableIdFromReference("outra:coisa")).toBeNull();
    expect(receivableIdFromReference(42)).toBeNull();
  });

  it("valor inválido rejeitado", () => {
    expect(validChargeAmount(37)).toBe(37);
    expect(validChargeAmount("12,50")).toBe(12.5);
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

  it("payload de cobrança mock", () => {
    expect(
      buildCheckoutPayload({ receivableId: ID, amount: 80, merchantCode: "M123" }),
    ).toMatchObject({ amount: 80, currency: "BRL", merchant_code: "M123" });
  });
});
