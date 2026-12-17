import { describe, expect, it } from "vitest";
import {
  CHARGE_OPTIONS,
  loadLastChargeMethod,
  recommendedMethod,
  saveLastChargeMethod,
} from "./charge-options";

describe("charge-options", () => {
  it("oferece Pix direto, SumUp Pix, SumUp cartão e Stripe", () => {
    expect(CHARGE_OPTIONS.map((o) => o.method)).toEqual([
      "pix",
      "sumup-pix",
      "sumup-card",
      "stripe",
    ]);
  });
  it("recomenda Pix direto com chave, senão SumUp Pix", () => {
    expect(recommendedMethod(true)).toBe("pix");
    expect(recommendedMethod(false)).toBe("sumup-pix");
  });
  it("método antigo sumup vira sumup-pix", () => {
    const storage = { getItem: () => "sumup", setItem: () => undefined };
    expect(loadLastChargeMethod(storage)).toBe("sumup-pix");
  });
  it("lembra a última escolha e ignora valor inválido", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    saveLastChargeMethod(storage, "stripe");
    expect(loadLastChargeMethod(storage)).toBe("stripe");
    store.set("decode-charge-method", "outro");
    expect(loadLastChargeMethod(storage)).toBeNull();
  });
});
