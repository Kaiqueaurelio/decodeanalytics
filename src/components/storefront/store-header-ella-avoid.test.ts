import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regressão (reteste iPhone 17/12/2026): a mascote estacionava no canto
// superior direito cobrindo Buscar/carrinho/menu porque o header da loja
// não era zona proibida. Ele precisa seguir marcado data-ella-avoid.
describe("header da loja é zona proibida da mascote", () => {
  it("StoreShell marca o header com data-ella-avoid", () => {
    const source = readFileSync("src/components/storefront/StoreShell.tsx", "utf8");
    expect(source).toMatch(/<header\s+data-ella-avoid/);
  });

  it("patrulha não atravessa controle quando não há caminho livre", () => {
    const source = readFileSync("src/components/EllaFab.tsx", "utf8");
    expect(source).toContain("if (pathClear.length === 0) return;");
    expect(source).not.toContain("pathClear.length > 0 ? pathClear : scored");
  });
});
