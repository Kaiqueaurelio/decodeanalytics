import { describe, expect, it } from "vitest";
import {
  amountToCents,
  isStripePaid,
  isStripeSettleEvent,
  isValidReceivableId,
  parseStripeWebhookEvent,
} from "./stripe";

const ID = "123e4567-e89b-12d3-a456-426614174000";

describe("stripe", () => {
  it("só payment_status paid é pago confirmado", () => {
    expect(isStripePaid({ payment_status: "paid" })).toBe(true);
    expect(isStripePaid({ payment_status: "unpaid" })).toBe(false);
    expect(isStripePaid({ status: "complete" })).toBe(false);
    expect(isStripePaid(null)).toBe(false);
  });

  it("valor vira centavos, inválido rejeitado", () => {
    expect(amountToCents(37)).toBe(3700);
    expect(amountToCents("12,50")).toBe(1250);
    expect(amountToCents(0)).toBeNull();
    expect(amountToCents(-5)).toBeNull();
    expect(amountToCents("abc")).toBeNull();
  });

  it("id de conta validado", () => {
    expect(isValidReceivableId(ID)).toBe(true);
    expect(isValidReceivableId("outra-coisa")).toBe(false);
    expect(isValidReceivableId(42)).toBe(false);
  });

  it("webhook válido extrai sessão, conta e pago", () => {
    expect(
      parseStripeWebhookEvent({
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_123",
            payment_status: "paid",
            metadata: { receivable_id: ID },
          },
        },
      }),
    ).toEqual({
      type: "checkout.session.completed",
      sessionId: "cs_123",
      receivableId: ID,
      paid: true,
    });
    expect(parseStripeWebhookEvent(null)).toBeNull();
    expect(parseStripeWebhookEvent({ type: "x" })).toBeNull();
  });

  it("só eventos de pagamento confirmado baixam", () => {
    expect(isStripeSettleEvent("checkout.session.completed")).toBe(true);
    expect(isStripeSettleEvent("checkout.session.async_payment_succeeded")).toBe(true);
    expect(isStripeSettleEvent("checkout.session.expired")).toBe(false);
  });
});
