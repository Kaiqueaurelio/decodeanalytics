import { describe, expect, it } from "vitest";
import {
  actionsForRoles,
  canUseEllaAction,
  isMutatingAction,
  parseLocalAdminCommand,
  summarizeAdminAction,
  summarizeCashStatus,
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

describe("cash_status compartilhado (ferramenta + fallback)", () => {
  it("soma entradas/saídas, saldo e by_method com sinal", () => {
    const s = summarizeCashStatus([
      { type: "entrada", amount: 100, payment_method: "pix", category: "Venda" },
      { type: "entrada", amount: "37.50", payment_method: "dinheiro", category: "Venda" },
      { type: "saida", amount: 20, payment_method: "pix", category: "Custo" },
      { type: "saida", amount: 5, payment_method: null, category: "Taxa" },
    ]);
    expect(s.total_in).toBe(137.5);
    expect(s.total_out).toBe(25);
    expect(s.balance).toBe(112.5);
    expect(s.entries_count).toBe(4);
    expect(s.by_method).toEqual({ pix: 80, dinheiro: 37.5, outro: -5 });
  });

  it("lançamento interno __decode_* não entra no caixa", () => {
    const s = summarizeCashStatus([
      { type: "entrada", amount: 999, payment_method: "pix", category: "__decode_meta" },
      { type: "entrada", amount: 10, payment_method: "pix", category: "Venda" },
    ]);
    expect(s).toMatchObject({ total_in: 10, balance: 10, entries_count: 1 });
  });

  it("dia vazio é zero honesto", () => {
    expect(summarizeCashStatus([])).toEqual({
      total_in: 0,
      total_out: 0,
      balance: 0,
      entries_count: 0,
      by_method: {},
    });
  });
});
