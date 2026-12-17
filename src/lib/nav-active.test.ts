import { describe, expect, it } from "vitest";
import { currentNavItem, isNavPathActive } from "./nav-active";

const NAV = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/ella", label: "Assistente Ella" },
  { to: "/ella-training", label: "Treinar Ella" },
  { to: "/ella-sandbox", label: "Testar Ella" },
  { to: "/orders", label: "Ordens de Serviço" },
];

describe("match de navegação por segmento", () => {
  it("/ella-training não casa com /ella", () => {
    expect(isNavPathActive("/ella-training", "/ella")).toBe(false);
    expect(isNavPathActive("/ella-sandbox", "/ella")).toBe(false);
    expect(currentNavItem("/ella-training", NAV)?.label).toBe("Treinar Ella");
    expect(currentNavItem("/ella-sandbox", NAV)?.label).toBe("Testar Ella");
  });

  it("rota exata e sub-rota casam", () => {
    expect(isNavPathActive("/ella", "/ella")).toBe(true);
    expect(isNavPathActive("/orders/123", "/orders")).toBe(true);
    expect(currentNavItem("/orders/123", NAV)?.label).toBe("Ordens de Serviço");
  });

  it("dashboard só casa exato; rota desconhecida não casa", () => {
    expect(isNavPathActive("/dashboard", "/dashboard")).toBe(true);
    expect(isNavPathActive("/dashboard/x", "/dashboard")).toBe(false);
    expect(currentNavItem("/nada", NAV)).toBeUndefined();
  });
});
