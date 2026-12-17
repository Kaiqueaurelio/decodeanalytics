import { describe, expect, it } from "vitest";
import { normalizeBrazilWhatsApp, waMeLink } from "./whatsapp";

describe("normalizeBrazilWhatsApp", () => {
  it("adiciona o DDI 55 ao número salvo sem DDI", () => {
    expect(normalizeBrazilWhatsApp("(11) 93922-2885")).toBe("5511939222885");
    expect(normalizeBrazilWhatsApp("11939222885")).toBe("5511939222885");
  });

  it("mantém número que já tem DDI, sem duplicar", () => {
    expect(normalizeBrazilWhatsApp("+55 11 93922-2885")).toBe("5511939222885");
    expect(normalizeBrazilWhatsApp("5511939222885")).toBe("5511939222885");
  });

  it("rejeita vazio e curto demais", () => {
    expect(normalizeBrazilWhatsApp("")).toBe("");
    expect(normalizeBrazilWhatsApp(null)).toBe("");
    expect(normalizeBrazilWhatsApp("93922-2885")).toBe("");
  });

  it("monta wa.me com DDI", () => {
    expect(waMeLink("Olá!", "(11) 93922-2885")).toBe("https://wa.me/5511939222885?text=Ol%C3%A1!");
  });
});
