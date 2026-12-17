import { describe, expect, it } from "vitest";
import {
  boxOf,
  budgetUsage,
  cashEntriesCsv,
  discountAmount,
  dueBucket,
  findPossibleDuplicate,
  isCashSessionOpenToday,
  normalizePaymentMethod,
  normalizeSearchText,
  groupCashFlow,
  monthSummary,
  parseReceiptText,
  paymentMethodTotals,
  profitByProduct,
  project30Days,
  quoteText,
  receiptText,
  salesStats,
  topProducts,
  visibleEntries,
  withBoxNotes,
  type FinanceEntry,
} from "./finance";
import { DECODE_CATALOG_SEED, missingCatalogItems } from "./catalog-seed";

const entry = (partial: Partial<FinanceEntry>): FinanceEntry => ({
  type: "entrada",
  description: "Venda",
  category: "Venda PDV",
  amount: 100,
  entry_date: "2026-12-16",
  payment_method: "Pix",
  ...partial,
});

describe("caixas Decode/Pessoal e lançamentos internos", () => {
  it("identifica caixa pessoal pelo marcador e pela coluna", () => {
    expect(boxOf(entry({ notes: withBoxNotes("mercado", "pessoal") }))).toBe("pessoal");
    expect(boxOf(entry({ box: "pessoal" }))).toBe("pessoal");
    expect(boxOf(entry({}))).toBe("decode");
  });

  it("esconde lançamentos internos de configuração", () => {
    const rows = [entry({}), entry({ category: "__decode_finance__", amount: 0 })];
    expect(visibleEntries(rows)).toHaveLength(1);
  });
});

describe("fluxo de caixa agrupado", () => {
  const entries = [
    entry({ entry_date: "2026-11-30", amount: 500 }),
    entry({ entry_date: "2026-12-01", amount: 100 }),
    entry({ entry_date: "2026-12-01", type: "saida", amount: 40, category: "Material" }),
    entry({ entry_date: "2026-12-02", amount: 50 }),
  ];

  it("calcula saldo inicial, resultado e acumulado por dia", () => {
    const flow = groupCashFlow(entries, "dia", { from: "2026-12-01", to: "2026-12-31" });
    expect(flow.initialBalance).toBe(500);
    expect(flow.rows.map((r) => r.balance)).toEqual([560, 610]);
    expect(flow.totals).toEqual({ in: 150, out: 40 });
  });

  it("agrupa por semana (segunda) e por mês", () => {
    const week = groupCashFlow(entries, "semana", { from: "2026-12-01", to: "2026-12-31" });
    expect(week.rows).toHaveLength(1);
    expect(week.rows[0].result).toBe(110);
    const month = groupCashFlow(entries, "mes", { from: "2026-11-01", to: "2026-12-31" });
    expect(month.rows.map((r) => r.key)).toEqual(["2026-11", "2026-12"]);
  });
});

describe("projeção e vencimentos", () => {
  it("projeta 30 dias e aponta saldo negativo", () => {
    const projection = project30Days(
      100,
      [{ amount: 50, due_date: "2026-12-20", status: "pendente" }],
      [{ amount: 200, due_date: "2026-12-18", status: "pendente" }],
      "2026-12-16",
    );
    expect(projection.rows).toHaveLength(30);
    expect(projection.firstNegativeDate).toBe("2026-12-18");
    expect(projection.rows.at(-1)?.balance).toBe(-50);
  });

  it("ignora contas pagas/canceladas e classifica vencimento", () => {
    expect(dueBucket("2026-12-15", "2026-12-16")).toBe("vencida");
    expect(dueBucket("2026-12-16", "2026-12-16")).toBe("hoje");
    expect(dueBucket("2026-12-17", "2026-12-16")).toBe("amanha");
    expect(dueBucket("2026-12-20", "2026-12-16", "pago")).toBe("paga");
  });
});

describe("resumo do mês e orçamento por categoria", () => {
  const entries = [
    entry({ entry_date: "2026-11-10", amount: 200 }),
    entry({ entry_date: "2026-12-02", amount: 300 }),
    entry({ entry_date: "2026-12-03", amount: 100 }),
    entry({
      entry_date: "2026-12-04",
      type: "saida",
      amount: 80,
      category: "Material",
      description: "Vinil",
    }),
  ];

  it("resume mês com melhor dia, maior gasto e comparação", () => {
    const summary = monthSummary(entries, "2026-12");
    expect(summary.in).toBe(400);
    expect(summary.sobra).toBe(320);
    expect(summary.bestDay).toEqual({ date: "2026-12-02", total: 300 });
    expect(summary.biggestExpense?.description).toBe("Vinil");
    expect(summary.inChangePct).toBe(100);
  });

  it("alerta categoria acima do teto", () => {
    const usage = budgetUsage(entries, "2026-12", { Material: 50 });
    expect(usage[0]).toMatchObject({ category: "Material", spent: 80, over: true, pct: 160 });
  });
});

describe("vendas, produtos e lucro", () => {
  it("ticket médio ignora venda cancelada", () => {
    const stats = salesStats([
      { total: 100, paid: 100 },
      { total: 50, paid: 0 },
      { total: 999, paid: 999, production_status: "cancelado" },
    ]);
    expect(stats).toMatchObject({ count: 2, total: 150, ticketMedio: 75, open: 50 });
  });

  it("mais vendidos e lucro com custo conhecido/desconhecido", () => {
    const items = [
      { description: "Caneca", quantity: 2, unit_price: 37, subtotal: 74, service_id: "s1" },
      { description: "Camiseta", quantity: 1, unit_price: 45, subtotal: 45, service_id: "s2" },
      { description: "Caneca", quantity: 1, unit_price: 37, subtotal: 37, service_id: "s1" },
    ];
    expect(topProducts(items)[0]).toMatchObject({ name: "Caneca", units: 3, revenue: 111 });
    const profit = profitByProduct(items, new Map([["s1", 20]]));
    expect(profit.find((p) => p.name === "Caneca")?.profit).toBe(51);
    expect(profit.find((p) => p.name === "Camiseta")?.profit).toBeNull();
  });

  it("item vendido sem descrição não derruba mais vendidos (regressão PDV)", () => {
    const items = [
      { description: null, quantity: 1, unit_price: 37, subtotal: 37, service_id: null },
      { description: "  ", quantity: null, unit_price: null, subtotal: null, service_id: null },
      { description: "Caneca", quantity: 2, unit_price: 37, subtotal: 74, service_id: "s1" },
    ];
    expect(() => topProducts(items)).not.toThrow();
    expect(topProducts(items)[0]).toMatchObject({ name: "Caneca", units: 2, revenue: 74 });
    expect(topProducts(items).some((p) => p.name === "Item sem descrição")).toBe(true);
  });

  it("separa pagamento misto por forma", () => {
    const totals = paymentMethodTotals([
      entry({ amount: 15, payment_method: "Misto (PIX QR Code: R$ 10,00 + Dinheiro: R$ 5,00)" }),
      entry({ amount: 20, payment_method: "Pix" }),
    ]);
    expect(totals.find((t) => t.method === "PIX QR Code")?.total).toBe(10);
    expect(totals.find((t) => t.method === "Dinheiro")?.total).toBe(5);
    expect(totals.find((t) => t.method === "Pix")?.total).toBe(20);
  });
});

describe("PDV: desconto, recibo e orçamento", () => {
  it("desconto em valor e percentual com teto no subtotal", () => {
    expect(discountAmount(100, "valor", 15)).toBe(15);
    expect(discountAmount(100, "percentual", 10)).toBe(10);
    expect(discountAmount(100, "valor", 500)).toBe(100);
  });

  it("recibo com cliente, troco e fiado", () => {
    const text = receiptText({
      number: 42,
      date: "2026-12-16",
      items: [{ name: "Canecas personalizadas", quantity: 2, unitPrice: 37 }],
      subtotal: 74,
      discount: 4,
      total: 70,
      payments: [{ method: "Dinheiro", amount: 100 }],
      change: 30,
      clientName: "Maria",
      clientWhatsapp: "11999999999",
    });
    expect(text).toContain("Recibo de venda nº 42");
    expect(text).toContain("Cliente: Maria");
    expect(text).toContain("Troco:");
    const fiado = receiptText({
      number: 43,
      date: "2026-12-16",
      items: [{ name: "Camisetas personalizadas", quantity: 1, unitPrice: 45 }],
      subtotal: 45,
      discount: 0,
      total: 45,
      payments: [{ method: "Fiado", amount: 45 }],
      fiadoDueDate: "2026-12-30",
    });
    expect(fiado).toContain("Fiado — vencimento em 30/12/2026");
  });

  it("orçamento com validade", () => {
    const text = quoteText({
      number: 7,
      items: [{ name: "Criação de sites", quantity: 1, unitPrice: 95 }],
      subtotal: 95,
      discount: 0,
      total: 95,
      validityDate: "2026-12-23",
    });
    expect(text).toContain("Orçamento nº 7");
    expect(text).toContain("Validade: até 23/12/2026");
  });
});

describe("exportação e comprovante", () => {
  it("CSV com ; e vírgula decimal", () => {
    const csv = cashEntriesCsv([entry({ amount: 37.5, description: "Caneca; azul" })]);
    expect(csv).toContain("Data;Descrição");
    expect(csv).toContain('"Caneca; azul"');
    expect(csv).toContain("37,50");
  });

  it("lê valor, data, hora, forma e categoria do texto do comprovante", () => {
    const parsed = parseReceiptText(
      "Papelaria Central\nPagamento Pix\n16/12/2026 14:32\nTotal R$ 1.234,56",
    );
    expect(parsed).toMatchObject({
      amount: 1234.56,
      date: "2026-12-16",
      time: "14:32",
      paymentMethod: "Pix",
      category: "Material",
    });
  });

  it("detecta possível duplicidade", () => {
    const existing = [
      entry({ amount: 50, description: "Papelaria Central", payment_method: "Pix" }),
    ];
    expect(
      findPossibleDuplicate(existing, {
        amount: 50,
        entry_date: "2026-12-16",
        description: "Papelaria",
        payment_method: "Pix",
      }),
    ).not.toBeNull();
    expect(
      findPossibleDuplicate(existing, {
        amount: 51,
        entry_date: "2026-12-16",
        description: "Papelaria",
      }),
    ).toBeNull();
  });

  it("duplicidade normaliza pagamento e tokens (PDV x manual, sem acento)", () => {
    expect(normalizePaymentMethod("PIX QR Code")).toBe("pix");
    expect(normalizePaymentMethod("Pix")).toBe("pix");
    expect(normalizePaymentMethod("Cartão de crédito")).toBe("credito");
    expect(normalizeSearchText("Caneca Personalizada — Açaí")).toBe("caneca personalizada acai");
    const existing = [
      entry({
        amount: 37,
        description: "PDV - 1x Caneca personalizada",
        payment_method: "PIX QR Code",
        box: "pessoal",
      }),
    ];
    // Mesmo valor/data, descrição manual sem acento e Pix "simples".
    expect(
      findPossibleDuplicate(existing, {
        amount: 37,
        entry_date: "2026-12-16",
        description: "caneca personalizada",
        payment_method: "Pix",
      }),
    ).not.toBeNull();
    // Valor/data iguais mas descrição e forma totalmente diferentes: sem aviso.
    expect(
      findPossibleDuplicate(existing, {
        amount: 37,
        entry_date: "2026-12-16",
        description: "Combustível posto",
        payment_method: "Dinheiro",
      }),
    ).toBeNull();
  });

  it("sessão de caixa só vale aberta hoje em São Paulo", () => {
    const now = new Date("2026-12-16T15:00:00-03:00");
    const base = { operator: "Kaique", initialAmount: 50 };
    expect(
      isCashSessionOpenToday({ ...base, openedAt: "2026-12-16T08:00:00-03:00" }, "2026-12-16", now),
    ).toBe(true);
    // Aberta ontem à noite (ainda que "ontem" em UTC seja outro dia).
    expect(
      isCashSessionOpenToday({ ...base, openedAt: "2026-12-15T23:30:00-03:00" }, "2026-12-16", now),
    ).toBe(false);
    expect(isCashSessionOpenToday({ ...base, openedAt: "lixo" }, "2026-12-16", now)).toBe(false);
    expect(
      isCashSessionOpenToday({ ...base, openedAt: "2026-12-16T20:00:00-03:00" }, "2026-12-16", now),
    ).toBe(false);
    expect(
      isCashSessionOpenToday(
        { operator: " ", initialAmount: -1, openedAt: "2026-12-16T08:00:00-03:00" },
        "2026-12-16",
        now,
      ),
    ).toBe(false);
    expect(isCashSessionOpenToday(null, "2026-12-16", now)).toBe(false);
  });
});

describe("catálogo inicial de 42 itens", () => {
  it("tem 42 itens, sob consulta sem preço e cobertura oculta", () => {
    expect(DECODE_CATALOG_SEED).toHaveLength(42);
    expect(DECODE_CATALOG_SEED.filter((i) => i.price === null).length).toBeGreaterThan(0);
    expect(DECODE_CATALOG_SEED.find((i) => i.name.startsWith("Cobertura"))).toMatchObject({
      price: 320,
      hidden: true,
    });
    expect(DECODE_CATALOG_SEED.find((i) => i.name.startsWith("Canecas"))?.price).toBe(37);
  });

  it("só semeia o que falta, sem duplicar existente com acento/caixa diferente", () => {
    const missing = missingCatalogItems(["canecas personalizadas", "CAMISÉTAS PERSONALIZADAS"]);
    expect(missing).toHaveLength(40);
  });
});
