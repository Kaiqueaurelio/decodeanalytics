import { describe, expect, it } from "vitest";
import { matchesStoreCategory, normalizeStoreCategory } from "./tokens";

describe("categorias da vitrine", () => {
  it("mapeia o rótulo Manutenção de PC para a categoria do banco", () => {
    expect(normalizeStoreCategory("Manutenção de PC")).toBe("Manutenção de Computadores");
    expect(normalizeStoreCategory("manutencao")).toBe("Manutenção de Computadores");
    expect(normalizeStoreCategory("Informática & TI")).toBe("Manutenção de Computadores");
  });

  it("filtro encontra os serviços de manutenção", () => {
    expect(matchesStoreCategory("Manutenção de Computadores", "Manutenção de PC")).toBe(true);
    expect(matchesStoreCategory("Manutenção de Computadores", "Manutenção de Computadores")).toBe(
      true,
    );
    expect(matchesStoreCategory("Canecas", "Manutenção de PC")).toBe(false);
    expect(matchesStoreCategory("Canecas", "todos")).toBe(true);
  });
});
