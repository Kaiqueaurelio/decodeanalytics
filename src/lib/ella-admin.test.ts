import { describe, expect, it } from "vitest";
import {
  actionsForRoles,
  canUseEllaAction,
  isMutatingAction,
  parseLocalAdminCommand,
  summarizeAdminAction,
  undoTableFor,
} from "./ella-admin";

describe("Ella Admin Plus — trava por papel", () => {
  it("administrador pode executar escrita", () => {
    for (const role of ["administrador", "admin", "super_admin"]) {
      expect(canUseEllaAction([role], "create_client")).toBe(true);
      expect(canUseEllaAction([role], "create_pdv_sale")).toBe(true);
      expect(canUseEllaAction([role], "delete_client")).toBe(true);
      expect(canUseEllaAction([role], "set_user_role")).toBe(true);
    }
  });

  it("usuário comum e equipe não-administradora NÃO executam escrita", () => {
    for (const roles of [
      [],
      ["cliente"],
      ["atendente"],
      ["producao"],
      ["financeiro"],
      ["vendedor"],
    ]) {
      expect(canUseEllaAction(roles, "create_client")).toBe(false);
      expect(canUseEllaAction(roles, "create_order")).toBe(false);
      expect(canUseEllaAction(roles, "add_cash_entry")).toBe(false);
      expect(canUseEllaAction(roles, "delete_service")).toBe(false);
      expect(canUseEllaAction(roles, "set_user_role")).toBe(false);
    }
  });

  it("equipe consulta, visitante não consulta nada interno", () => {
    expect(canUseEllaAction(["atendente"], "list_clients")).toBe(true);
    expect(canUseEllaAction(["financeiro"], "cash_status")).toBe(true);
    expect(canUseEllaAction([], "list_clients")).toBe(false);
    expect(canUseEllaAction(["cliente"], "dashboard_summary")).toBe(false);
    expect(canUseEllaAction(["atendente"], "list_users")).toBe(false);
    expect(canUseEllaAction(["administrador"], "list_users")).toBe(true);
  });

  it("ações desconhecidas são negadas", () => {
    expect(canUseEllaAction(["administrador"], "drop_database")).toBe(false);
    expect(actionsForRoles([])).toEqual([]);
    expect(actionsForRoles(["administrador"]).length).toBeGreaterThan(
      actionsForRoles(["atendente"]).length,
    );
  });
});

describe("confirmação e resumo", () => {
  it("classifica escrita x leitura", () => {
    expect(isMutatingAction("create_quote")).toBe(true);
    expect(isMutatingAction("sales_today")).toBe(false);
  });

  it("resume venda e OS com total", () => {
    const summary = summarizeAdminAction("create_pdv_sale", {
      clientName: "Maria",
      items: [{ description: "Caneca", quantity: 2, unit_price: 37 }],
      payment_method: "pix",
    });
    expect(summary).toContain("Maria");
    expect(summary).toContain("74");
    expect(summary).toContain("pix");
  });

  it("desfazer mapeia criações para a tabela certa", () => {
    expect(undoTableFor("create_client")).toBe("clients");
    expect(undoTableFor("add_cash_entry")).toBe("cash_entries");
    expect(undoTableFor("delete_client")).toBeNull();
  });
});

describe("comandos locais sem IA", () => {
  it("entende consultas", () => {
    expect(parseLocalAdminCommand("qual o saldo do caixa de hoje?")).toMatchObject({
      kind: "query",
      action: "cash_status",
    });
    expect(parseLocalAdminCommand("quanto vendi hoje?")).toMatchObject({
      kind: "query",
      action: "sales_today",
    });
    expect(parseLocalAdminCommand("buscar cliente Maria")).toMatchObject({
      kind: "query",
      action: "list_clients",
    });
  });

  it("cadastro de cliente vira ação aguardando confirmação, sem inventar dado", () => {
    const cmd = parseLocalAdminCommand("cadastra o cliente João Silva, whatsapp 11999998888");
    expect(cmd).toMatchObject({ kind: "mutating", action: "create_client" });
    expect(parseLocalAdminCommand("cadastra um cliente")).toMatchObject({ kind: "needs_info" });
  });

  it("lançamento de caixa com valor e descrição", () => {
    const cmd = parseLocalAdminCommand(
      "lança uma entrada de R$ 150,00 de venda de canecas via pix",
    );
    expect(cmd).toMatchObject({
      kind: "mutating",
      action: "add_cash_entry",
      input: { type: "entrada", amount: 150, payment_method: "pix" },
    });
    expect(parseLocalAdminCommand("lança uma entrada de 50")).toMatchObject({
      kind: "needs_info",
    });
  });

  it("frase desconhecida não executa nada", () => {
    expect(parseLocalAdminCommand("me conta uma piada")).toBeNull();
  });
});
