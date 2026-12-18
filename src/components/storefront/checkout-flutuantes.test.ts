import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regressão (checkout mobile): mascote cobria Pagar agora/Finalizar/
// Esvaziar e o WhatsApp flutuante cobria a barra fixa FINALIZAR.
describe("checkout mobile sem flutuante sobre botão", () => {
  it("mascote some no carrinho e botões são zona proibida", () => {
    const fab = readFileSync("src/components/EllaFab.tsx", "utf8");
    expect(fab).toContain('audience === "public" && pathname === "/carrinho"');
    const cart = readFileSync("src/routes/carrinho.tsx", "utf8");
    expect(cart).toMatch(/data-ella-avoid\s*\n\s*onClick=\{clear\}/);
    expect(cart).toMatch(/data-ella-avoid\s*\n\s*className="fixed inset-x-0/);
    const panel = readFileSync("src/components/storefront/CheckoutPanel.tsx", "utf8");
    expect(panel).toContain('data-ella-avoid');
  });

  it("WhatsApp sobe acima da barra fixa no carrinho", () => {
    const shell = readFileSync("src/components/storefront/StoreShell.tsx", "utf8");
    expect(shell).toContain('pathname === "/carrinho"');
    expect(shell).toContain("bottom-[calc(env(safe-area-inset-bottom)+10rem)]");
  });
});
