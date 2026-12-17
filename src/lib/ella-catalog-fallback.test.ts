import { describe, expect, it } from "vitest";
import {
  catalogKeywords,
  formatCatalogFallbackAnswer,
  matchCatalogProducts,
} from "./ella-catalog-fallback";

const catalog = [
  {
    name: "Caneca Personalizada",
    category: "Personalizados",
    slug: "caneca-personalizada",
    base_price: 37,
  },
  {
    name: "Caneca Mágica Térmica",
    category: "Personalizados",
    slug: "caneca-magica",
    base_price: 49.9,
  },
  {
    name: "Camiseta Personalizada",
    category: "Vestuário",
    slug: "camiseta-personalizada",
    base_price: 45,
  },
  { name: "Banner Lona 440g", category: "Impressão", slug: "banner-lona", base_price: 0 },
];

describe("fallback de catálogo da Ella pública", () => {
  it("responde preço da caneca com valor real do catálogo", () => {
    const matches = matchCatalogProducts("Quanto custa a caneca?", catalog);
    expect(matches[0]?.name).toBe("Caneca Personalizada");
    const answer = formatCatalogFallbackAnswer(matches, true);
    expect(answer).toContain("Caneca Personalizada");
    expect(answer).toContain("37");
    expect(answer).not.toContain("probleminha");
  });

  it("preço zero vira sob consulta e preços ocultos não vazam", () => {
    const banner = matchCatalogProducts("preço do banner", catalog);
    expect(formatCatalogFallbackAnswer(banner, true)).toContain("sob consulta");
    const caneca = matchCatalogProducts("caneca", catalog);
    expect(formatCatalogFallbackAnswer(caneca, false)).not.toContain("37");
  });

  it("sem match real não inventa produto", () => {
    expect(matchCatalogProducts("vocês vendem foguete espacial?", catalog)).toEqual([]);
    expect(formatCatalogFallbackAnswer([], true)).toBeNull();
    expect(catalogKeywords("oi, tudo bem?")).toEqual([]);
  });
});
