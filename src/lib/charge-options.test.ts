import { describe, expect, it } from "vitest";
import {
  CHARGE_OPTIONS,
  loadLastChargeMethod,
  recommendedMethod,
  saveLastChargeMethod,
} from "./charge-options";

describe("charge-options", () => {
  it("oferece Pix direto, SumUp e Stripe", () => {
    expect(CHARGE_OPTIONS.map((o) => o.method)).toEqual(["pix", "sumup", "stripe"]);
  });
  it("recomenda Pix direto com chave, senão SumUp", () => {
    expect(recommendedMethod(true)).toBe("pix");
    expect(recommendedMethod(false)).toBe("sumup");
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
