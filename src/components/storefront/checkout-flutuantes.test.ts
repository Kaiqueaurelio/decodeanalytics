import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estimateCouponDiscount } from "@/lib/coupon";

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
    expect(panel).toContain("data-ella-avoid");
  });

  it("WhatsApp sobe acima da barra fixa no carrinho", () => {
    const shell = readFileSync("src/components/storefront/StoreShell.tsx", "utf8");
    expect(shell).toContain('pathname === "/carrinho"');
    expect(shell).toContain("bottom-[calc(env(safe-area-inset-bottom)+10rem)]");
  });

  // Regressão 19/12/2026: WhatsApp à direita cobria "Prefiro finalizar
  // pelo WhatsApp" e parte do cartão Stripe conforme a rolagem.
  it("WhatsApp vai para a esquerda no carrinho, longe do checkout", () => {
    const shell = readFileSync("src/components/storefront/StoreShell.tsx", "utf8");
    expect(shell).toContain('left: "calc(env(safe-area-inset-left) + 1.25rem)"');
    expect(shell).toContain('right: "auto"');
  });

  // Regressão 19/12/2026: barra fixa mostrava R$ 37,00 com BEMVINDO10
  // aplicado (total correto R$ 33,30 no painel).
  it("barra fixa reflete o total com desconto do cupom", () => {
    const cart = readFileSync("src/routes/carrinho.tsx", "utf8");
    expect(cart).toContain("estimateCouponDiscount(coupon, total)");
    expect(cart).toContain("money(totalWithDiscount)");
    expect(cart).toContain("onCouponChange={setCoupon}");
    const panel = readFileSync("src/components/storefront/CheckoutPanel.tsx", "utf8");
    expect(panel).toContain('from "@/lib/coupon"');
    expect(panel).toContain("estimateCouponDiscount(coupon, subtotal)");
  });

  it("BEMVINDO10 dá 10% e cupom inválido não desconta", () => {
    expect(estimateCouponDiscount("BEMVINDO10", 37)).toBeCloseTo(3.7);
    expect(estimateCouponDiscount(" bemvindo10 ", 37)).toBeCloseTo(3.7);
    expect(estimateCouponDiscount("OUTRO", 37)).toBe(0);
    expect(estimateCouponDiscount("", 37)).toBe(0);
  });
});
