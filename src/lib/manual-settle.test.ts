import { describe, expect, it } from "vitest";
import {
  MANUAL_SETTLE_OPTIONS,
  defaultManualSettleMethod,
  manualSettleLabel,
} from "./manual-settle";

describe("baixa manual — forma de pagamento", () => {
  it("oferece dinheiro, Pix e cartão", () => {
    expect(MANUAL_SETTLE_OPTIONS.map((o) => o.value)).toEqual(["dinheiro", "pix", "cartao"]);
    expect(manualSettleLabel("dinheiro")).toBe("Dinheiro");
    expect(manualSettleLabel("cartao")).toBe("Cartão");
  });

  it("pré-seleciona pela forma já registrada, sem travar a troca", () => {
    expect(defaultManualSettleMethod("dinheiro")).toBe("dinheiro");
    expect(defaultManualSettleMethod("Dinheiro")).toBe("dinheiro");
    expect(defaultManualSettleMethod("cartão")).toBe("cartao");
    expect(defaultManualSettleMethod("card")).toBe("cartao");
    expect(defaultManualSettleMethod("pix")).toBe("pix");
    expect(defaultManualSettleMethod(null, undefined)).toBe("pix");
    expect(defaultManualSettleMethod("Cobrança avulsa")).toBe("pix");
  });
});
