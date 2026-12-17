import { waMeLink } from "@/lib/whatsapp";
import { parseMoneyBR } from "./format";

// Regras financeiras puras do PDV + dashboard da Decode Analytics.
// Sem acesso a banco/rede aqui: tudo é calculável e testável isoladamente.
// Valores em reais (number), datas date-only YYYY-MM-DD no fuso America/Sao_Paulo.

export interface FinanceEntry {
  id?: string;
  type: string; // "entrada" | "saida"
  description?: string | null;
  category?: string | null;
  amount: number | string;
  entry_date: string;
  payment_method?: string | null;
  notes?: string | null;
  client_id?: string | null;
  order_id?: string | null;
  created_at?: string | null;
  box?: string | null;
}

export type CashBox = "decode" | "pessoal";
export type Granularity = "dia" | "semana" | "mes";

export const PERSONAL_BOX_MARKER = "[caixa:pessoal]";
export const INTERNAL_CATEGORY_PREFIX = "__decode_";

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
/** Valor monetário arredondado; strings passam pelo parser pt-BR único. */
export const money = (v: number | string | null | undefined) => round2(parseMoneyBR(v) ?? 0);

/** Hoje (YYYY-MM-DD) no fuso America/Sao_Paulo, independente do fuso do aparelho. */
export function spToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

export function monthKeyOf(iso: string): string {
  return iso.slice(0, 7);
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

/** Lançamentos internos de configuração (metas, contas a pagar em fallback) não são caixa. */
export function isInternalEntry(entry: Pick<FinanceEntry, "category">): boolean {
  return (entry.category ?? "").startsWith(INTERNAL_CATEGORY_PREFIX);
}

export function visibleEntries<T extends FinanceEntry>(entries: T[]): T[] {
  return entries.filter((e) => !isInternalEntry(e));
}

/** Caixa do lançamento: coluna `box` (migration) ou marcador nas observações (fallback atual). */
export function boxOf(entry: FinanceEntry): CashBox {
  if (entry.box === "pessoal") return "pessoal";
  if (entry.box === "decode") return "decode";
  return (entry.notes ?? "").includes(PERSONAL_BOX_MARKER) ? "pessoal" : "decode";
}

export function withBoxNotes(notes: string | null | undefined, box: CashBox): string {
  const clean = (notes ?? "").replace(PERSONAL_BOX_MARKER, "").trim();
  if (box !== "pessoal") return clean;
  return clean ? `${PERSONAL_BOX_MARKER} ${clean}` : PERSONAL_BOX_MARKER;
}

export function filterByBox<T extends FinanceEntry>(entries: T[], box: CashBox | "geral"): T[] {
  const visible = visibleEntries(entries);
  if (box === "geral") return visible;
  return visible.filter((e) => boxOf(e) === box);
}

export function entryTotals(entries: FinanceEntry[]): { in: number; out: number; balance: number } {
  let inn = 0;
  let out = 0;
  for (const e of visibleEntries(entries)) {
    if (e.type === "entrada") inn += money(e.amount);
    else if (e.type === "saida") out += money(e.amount);
  }
  return { in: round2(inn), out: round2(out), balance: round2(inn - out) };
}

function weekKeyOf(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = (date.getUTCDay() + 6) % 7; // segunda = 0
  return addDaysIso(iso, -dow);
}

export interface FlowRow {
  key: string;
  label: string;
  in: number;
  out: number;
  result: number;
  balance: number;
}

const fmtDayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Fluxo agrupado por dia/semana/mês dentro do período, com saldo acumulado
 * partindo do saldo inicial (lançamentos anteriores ao período).
 */
export function groupCashFlow(
  entries: FinanceEntry[],
  granularity: Granularity,
  period: { from: string; to: string },
): { initialBalance: number; rows: FlowRow[]; totals: { in: number; out: number } } {
  const visible = visibleEntries(entries);
  const initialBalance = entryTotals(visible.filter((e) => e.entry_date < period.from)).balance;
  const buckets = new Map<string, { in: number; out: number }>();
  const keyOf = (iso: string) =>
    granularity === "dia" ? iso : granularity === "semana" ? weekKeyOf(iso) : monthKeyOf(iso);
  for (const e of visible) {
    if (e.entry_date < period.from || e.entry_date > period.to) continue;
    const key = keyOf(e.entry_date);
    const bucket = buckets.get(key) ?? { in: 0, out: 0 };
    if (e.type === "entrada") bucket.in += money(e.amount);
    else if (e.type === "saida") bucket.out += money(e.amount);
    buckets.set(key, bucket);
  }
  let balance = initialBalance;
  let totalIn = 0;
  let totalOut = 0;
  const rows: FlowRow[] = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, bucket]) => {
      const result = round2(bucket.in - bucket.out);
      balance = round2(balance + result);
      totalIn += bucket.in;
      totalOut += bucket.out;
      const label =
        granularity === "mes"
          ? `${key.slice(5, 7)}/${key.slice(0, 4)}`
          : granularity === "semana"
            ? `Sem. ${fmtDayLabel(key)}`
            : fmtDayLabel(key);
      return {
        key,
        label,
        in: round2(bucket.in),
        out: round2(bucket.out),
        result,
        balance,
      };
    });
  return { initialBalance, rows, totals: { in: round2(totalIn), out: round2(totalOut) } };
}

export interface CategoryTotal {
  category: string;
  total: number;
  count: number;
}

export function categoryTotals(
  entries: FinanceEntry[],
  type: "entrada" | "saida",
): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const e of visibleEntries(entries)) {
    if (e.type !== type) continue;
    const category = (e.category ?? "").trim() || "Sem categoria";
    const row = map.get(category) ?? { category, total: 0, count: 0 };
    row.total = round2(row.total + money(e.amount));
    row.count += 1;
    map.set(category, row);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface DueItem {
  amount: number | string;
  due_date?: string | null;
  status?: string | null;
}

export interface ProjectionDay {
  date: string;
  in: number;
  out: number;
  balance: number;
}

/** Projeção diária dos próximos N dias a partir de contas a receber/pagar em aberto. */
export function project30Days(
  currentBalance: number,
  receivables: DueItem[],
  payables: DueItem[],
  today: string,
  days = 30,
): { rows: ProjectionDay[]; minBalance: number; firstNegativeDate: string | null } {
  const open = (item: DueItem) =>
    item.status !== "pago" && item.status !== "cancelado" && money(item.amount) > 0;
  const byDate = new Map<string, { in: number; out: number }>();
  const add = (item: DueItem, kind: "in" | "out") => {
    if (!open(item)) return;
    const due = item.due_date && item.due_date > today ? item.due_date : today;
    if (due > addDaysIso(today, days - 1)) return;
    const bucket = byDate.get(due) ?? { in: 0, out: 0 };
    bucket[kind] += money(item.amount);
    byDate.set(due, bucket);
  };
  receivables.forEach((r) => add(r, "in"));
  payables.forEach((p) => add(p, "out"));

  let balance = money(currentBalance);
  let minBalance = balance;
  let firstNegativeDate: string | null = balance < 0 ? today : null;
  const rows: ProjectionDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysIso(today, i);
    const bucket = byDate.get(date) ?? { in: 0, out: 0 };
    balance = round2(balance + bucket.in - bucket.out);
    if (balance < minBalance) minBalance = balance;
    if (balance < 0 && !firstNegativeDate) firstNegativeDate = date;
    rows.push({ date, in: round2(bucket.in), out: round2(bucket.out), balance });
  }
  return { rows, minBalance, firstNegativeDate };
}

export type DueBucket = "vencida" | "hoje" | "amanha" | "futura" | "sem_data" | "paga";

export function dueBucket(
  dueDate: string | null | undefined,
  today: string,
  status?: string | null,
): DueBucket {
  if (status === "pago" || status === "cancelado") return "paga";
  if (!dueDate) return "sem_data";
  if (dueDate < today) return "vencida";
  if (dueDate === today) return "hoje";
  if (dueDate === addDaysIso(today, 1)) return "amanha";
  return "futura";
}

export interface MonthSummary {
  month: string;
  in: number;
  out: number;
  sobra: number;
  bestDay: { date: string; total: number } | null;
  biggestExpense: { description: string; amount: number; date: string } | null;
  prevIn: number;
  prevOut: number;
  inChangePct: number | null;
  outChangePct: number | null;
}

export function monthSummary(entries: FinanceEntry[], month: string): MonthSummary {
  const visible = visibleEntries(entries);
  const inMonth = visible.filter((e) => monthKeyOf(e.entry_date) === month);
  const prev = shiftMonth(month, -1);
  const inPrev = visible.filter((e) => monthKeyOf(e.entry_date) === prev);
  const totals = entryTotals(inMonth);
  const prevTotals = entryTotals(inPrev);

  const byDay = new Map<string, number>();
  for (const e of inMonth) {
    if (e.type !== "entrada") continue;
    byDay.set(e.entry_date, round2((byDay.get(e.entry_date) ?? 0) + money(e.amount)));
  }
  const best = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const expenses = inMonth
    .filter((e) => e.type === "saida")
    .sort((a, b) => money(b.amount) - money(a.amount))[0];
  const pct = (cur: number, old: number) =>
    old === 0 ? null : round2(((cur - old) / Math.abs(old)) * 100);

  return {
    month,
    in: totals.in,
    out: totals.out,
    sobra: totals.balance,
    bestDay: best ? { date: best[0], total: best[1] } : null,
    biggestExpense: expenses
      ? {
          description: expenses.description ?? expenses.category ?? "Saída",
          amount: money(expenses.amount),
          date: expenses.entry_date,
        }
      : null,
    prevIn: prevTotals.in,
    prevOut: prevTotals.out,
    inChangePct: pct(totals.in, prevTotals.in),
    outChangePct: pct(totals.out, prevTotals.out),
  };
}

export interface BudgetUsage {
  category: string;
  spent: number;
  limit: number;
  pct: number;
  over: boolean;
}

export function budgetUsage(
  entries: FinanceEntry[],
  month: string,
  budgets: Record<string, number>,
): BudgetUsage[] {
  const spentByCategory = new Map(
    categoryTotals(
      visibleEntries(entries).filter((e) => monthKeyOf(e.entry_date) === month),
      "saida",
    ).map((row) => [row.category, row.total]),
  );
  return Object.entries(budgets)
    .filter(([, limit]) => Number(limit) > 0)
    .map(([category, limit]) => {
      const spent = spentByCategory.get(category) ?? 0;
      return {
        category,
        spent,
        limit: money(limit),
        pct: limit > 0 ? round2((spent / limit) * 100) : 0,
        over: spent > limit,
      };
    })
    .sort((a, b) => b.pct - a.pct);
}

export function goalProgress(current: number, goal: number | null | undefined): number | null {
  if (!goal || goal <= 0) return null;
  return Math.min(100, round2((current / goal) * 100));
}

// ---------- Vendas / produtos ----------

export interface SaleOrder {
  id?: string;
  number?: number;
  total: number | string;
  paid?: number | string;
  payment_status?: string | null;
  payment_method?: string | null;
  production_status?: string | null;
  created_at?: string | null;
  performed_on?: string | null;
  client_id?: string | null;
}

export function isCancelledOrder(order: SaleOrder): boolean {
  return order.production_status === "cancelado";
}

export function salesStats(orders: SaleOrder[]): {
  count: number;
  total: number;
  ticketMedio: number;
  received: number;
  open: number;
} {
  const valid = orders.filter((o) => !isCancelledOrder(o));
  const total = round2(valid.reduce((acc, o) => acc + money(o.total), 0));
  const received = round2(valid.reduce((acc, o) => acc + money(o.paid), 0));
  return {
    count: valid.length,
    total,
    ticketMedio: valid.length ? round2(total / valid.length) : 0,
    received,
    open: round2(total - received),
  };
}

export interface SoldItem {
  // order_items.description é anulável no banco (itens antigos/importados):
  // nunca assumir string aqui — foi o que derrubava o PDV inteiro.
  description: string | null;
  quantity: number | string | null;
  unit_price: number | string | null;
  subtotal?: number | string | null;
  service_id?: string | null;
}

export interface ProductSales {
  key: string;
  name: string;
  serviceId: string | null;
  units: number;
  revenue: number;
}

export function topProducts(items: SoldItem[], limit = 10): ProductSales[] {
  const map = new Map<string, ProductSales>();
  for (const item of items) {
    const description = (item.description ?? "").trim() || "Item sem descrição";
    const key = item.service_id ?? `desc:${description.toLowerCase()}`;
    const row =
      map.get(key) ??
      ({
        key,
        name: description,
        serviceId: item.service_id ?? null,
        units: 0,
        revenue: 0,
      } satisfies ProductSales);
    row.units += Number(item.quantity) || 0;
    row.revenue = round2(
      row.revenue +
        (item.subtotal != null
          ? money(item.subtotal)
          : money(Number(item.quantity) * money(item.unit_price))),
    );
    map.set(key, row);
  }
  return [...map.values()]
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
    .slice(0, limit);
}

export interface ProductProfit extends ProductSales {
  unitCost: number | null;
  totalCost: number | null;
  profit: number | null;
}

/** Lucro por produto; custo desconhecido vira null (nunca inventa custo). */
export function profitByProduct(
  items: SoldItem[],
  unitCostByServiceId: Map<string, number>,
): ProductProfit[] {
  return topProducts(items, Number.MAX_SAFE_INTEGER).map((row) => {
    const unitCost =
      row.serviceId != null && unitCostByServiceId.has(row.serviceId)
        ? money(unitCostByServiceId.get(row.serviceId))
        : null;
    const totalCost = unitCost == null ? null : round2(unitCost * row.units);
    return {
      ...row,
      unitCost,
      totalCost,
      profit: totalCost == null ? null : round2(row.revenue - totalCost),
    };
  });
}

/**
 * Totais por forma de pagamento a partir dos lançamentos de entrada.
 * Entende o formato misto gravado pelo PDV: "Misto (PIX QR Code: R$ 10,00 + Dinheiro: R$ 5,00)".
 */
export function paymentMethodTotals(
  entries: FinanceEntry[],
): { method: string; total: number; count: number }[] {
  const map = new Map<string, { method: string; total: number; count: number }>();
  const add = (method: string, amount: number) => {
    const key = method.trim() || "Não informado";
    const row = map.get(key) ?? { method: key, total: 0, count: 0 };
    row.total = round2(row.total + amount);
    row.count += 1;
    map.set(key, row);
  };
  for (const e of visibleEntries(entries)) {
    if (e.type !== "entrada") continue;
    const raw = (e.payment_method ?? "").trim();
    const mixed = /^Misto \((.*)\)$/.exec(raw);
    if (mixed) {
      let parsedAny = false;
      for (const part of mixed[1].split(" + ")) {
        const match = /^(.*): R\$\s*([\d.]+,\d{2})$/.exec(part.trim());
        if (match) {
          add(match[1], money(match[2]));
          parsedAny = true;
        }
      }
      if (parsedAny) continue;
    }
    add(raw, money(e.amount));
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

// ---------- PDV: desconto, recibo, orçamento ----------

export function discountAmount(
  subtotal: number,
  mode: "valor" | "percentual",
  value: number,
): number {
  const raw = mode === "percentual" ? (subtotal * Math.min(Math.max(value, 0), 100)) / 100 : value;
  return round2(Math.min(Math.max(raw, 0), subtotal));
}

export interface ReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

const brlText = (v: number) =>
  money(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dateText = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function receiptText(input: {
  number: number | string;
  date: string;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  total: number;
  payments: { method: string; amount: number }[];
  change?: number;
  clientName?: string;
  clientWhatsapp?: string;
  fiadoDueDate?: string | null;
  companyName?: string;
}): string {
  const lines: string[] = [
    `*${input.companyName ?? "Decode Analytics"}*`,
    `Recibo de venda nº ${input.number} — ${dateText(input.date)}`,
  ];
  if (input.clientName) {
    lines.push(
      `Cliente: ${input.clientName}${input.clientWhatsapp ? ` (${input.clientWhatsapp})` : ""}`,
    );
  }
  lines.push(
    "",
    ...input.items.map(
      (item) => `${item.quantity}x ${item.name} — ${brlText(item.quantity * item.unitPrice)}`,
    ),
  );
  lines.push("", `Subtotal: ${brlText(input.subtotal)}`);
  if (input.discount > 0) lines.push(`Desconto: -${brlText(input.discount)}`);
  lines.push(`*Total: ${brlText(input.total)}*`);
  for (const payment of input.payments) {
    lines.push(`Pagamento: ${payment.method} ${brlText(payment.amount)}`);
  }
  if (input.change && input.change > 0) lines.push(`Troco: ${brlText(input.change)}`);
  if (input.fiadoDueDate) {
    lines.push(`Fiado — vencimento em ${dateText(input.fiadoDueDate)}`);
  }
  lines.push("", "Obrigado pela preferência!");
  return lines.join("\n");
}

export function quoteText(input: {
  number: number | string;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  total: number;
  validityDate?: string | null;
  clientName?: string;
  companyName?: string;
}): string {
  const lines: string[] = [
    `*${input.companyName ?? "Decode Analytics"}*`,
    `Orçamento nº ${input.number}`,
  ];
  if (input.clientName) lines.push(`Cliente: ${input.clientName}`);
  lines.push(
    "",
    ...input.items.map(
      (item) => `${item.quantity}x ${item.name} — ${brlText(item.quantity * item.unitPrice)}`,
    ),
  );
  lines.push("", `Subtotal: ${brlText(input.subtotal)}`);
  if (input.discount > 0) lines.push(`Desconto: -${brlText(input.discount)}`);
  lines.push(`*Total: ${brlText(input.total)}*`);
  if (input.validityDate) lines.push(`Validade: até ${dateText(input.validityDate)}`);
  lines.push("", "Para aprovar, responda esta mensagem. Obrigado!");
  return lines.join("\n");
}

// ---------- Exportação ----------

const csvField = (value: string) =>
  /[";\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
const csvMoney = (v: number | string) => money(v).toFixed(2).replace(".", ",");

/** CSV do mês para Excel brasileiro: separador ; e decimais com vírgula. */
export function cashEntriesCsv(entries: FinanceEntry[]): string {
  const header = "Data;Descrição;Categoria;Caixa;Tipo;Forma de pagamento;Valor";
  const rows = visibleEntries(entries)
    .slice()
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date))
    .map((e) =>
      [
        dateText(e.entry_date),
        csvField(e.description ?? ""),
        csvField(e.category ?? ""),
        boxOf(e) === "pessoal" ? "Pessoal" : "Decode",
        e.type === "entrada" ? "Entrada" : "Saída",
        csvField(e.payment_method ?? ""),
        csvMoney(e.amount),
      ].join(";"),
    );
  return [header, ...rows].join("\r\n");
}

// ---------- Foto de comprovante (parse do texto lido) ----------

export interface ParsedReceipt {
  amount: number | null;
  date: string | null;
  time: string | null;
  paymentMethod: string | null;
  category: string | null;
  description: string | null;
}

const CATEGORY_HINTS: [RegExp, string][] = [
  [/mercado|supermercado|padaria|açougue|restaurante|lanchonete|ifood/i, "Alimentação"],
  [/posto|combust|gasolina|etanol|uber|99|ônibus|onibus|metrô|metro/i, "Transporte"],
  [/farmácia|farmacia|drogaria|hospital|clínica|clinica/i, "Saúde"],
  [/energia|enel|light|cemig|água|agua|sabesp|internet|vivo|claro|tim\b/i, "Contas"],
  [/papelaria|material|tinta|vinil|adesivo|impress/i, "Material"],
  [/aluguel|condomínio|condominio/i, "Aluguel"],
];

/** Extrai valor/data/hora/forma/categoria do texto de um comprovante (OCR ou IA de visão). */
export function parseReceiptText(text: string): ParsedReceipt {
  const clean = text.replace(/\s+/g, " ").trim();
  const amounts = [...clean.matchAll(/R\$\s*([\d.]+,\d{2})/g)].map((m) => money(m[1]));
  const totalMatch = /(?:total|valor(?:\s+pago)?|pagamento)[^\d]{0,20}R\$\s*([\d.]+,\d{2})/i.exec(
    clean,
  );
  const amount = totalMatch ? money(totalMatch[1]) : amounts.length ? Math.max(...amounts) : null;

  const dateMatch = /(\d{2})\/(\d{2})\/(\d{4})/.exec(clean);
  const date = dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : null;
  const timeMatch = /\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\b/.exec(clean);
  const time = timeMatch ? `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}` : null;

  let paymentMethod: string | null = null;
  if (/\bpix\b/i.test(clean)) paymentMethod = "Pix";
  else if (/crédito|credito/i.test(clean)) paymentMethod = "Cartão de crédito";
  else if (/débito|debito/i.test(clean)) paymentMethod = "Cartão de débito";
  else if (/dinheiro|espécie|especie/i.test(clean)) paymentMethod = "Dinheiro";
  else if (/boleto/i.test(clean)) paymentMethod = "Boleto";

  const category = CATEGORY_HINTS.find(([pattern]) => pattern.test(clean))?.[1] ?? null;
  const firstLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length >= 3 && !/R\$|\d{2}\/\d{2}/.test(line));

  return {
    amount,
    date,
    time,
    paymentMethod,
    category,
    description: firstLine ? firstLine.slice(0, 80) : null,
  };
}

/** Texto comparável sem acento/caixa/pontuação (busca e duplicidade). */
export function normalizeSearchText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const DESCRIPTION_STOP_TOKENS = new Set([
  "pdv",
  "venda",
  "vendas",
  "pagamento",
  "recebimento",
  "os",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "no",
  "na",
  "para",
  "com",
  "x",
]);

/** Tokens significativos da descrição: sem acento, sem "1x"/stopwords. */
export function descriptionTokens(value: string | null | undefined): string[] {
  return normalizeSearchText(value)
    .split(" ")
    .filter(
      (token) => token.length >= 3 && !/^\d+$/.test(token) && !DESCRIPTION_STOP_TOKENS.has(token),
    );
}

/**
 * Forma de pagamento comparável: "PIX QR Code", "PIX maquininha" e "Pix"
 * são o mesmo Pix; "Cartão de crédito"/"credito" idem. Misto mantém o
 * conjunto ordenado dos métodos citados.
 */
export function normalizePaymentMethod(value: string | null | undefined): string {
  const text = normalizeSearchText(value);
  if (!text) return "";
  const methods: string[] = [];
  if (text.includes("pix")) methods.push("pix");
  if (text.includes("credito")) methods.push("credito");
  if (text.includes("debito")) methods.push("debito");
  if (text.includes("dinheiro") || text.includes("especie")) methods.push("dinheiro");
  if (text.includes("boleto")) methods.push("boleto");
  if (text.includes("fiado")) methods.push("fiado");
  return methods.length ? [...new Set(methods)].sort().join("+") : text;
}

/**
 * Possível duplicidade: mesmo valor e data E (descrição com tokens em
 * comum OU mesma forma de pagamento normalizada). Quem chama decide:
 * o aviso NÃO bloqueia o lançamento (manual e PDV só alertam).
 * `entries` deve vir de TODOS os caixas (Decode + Pessoal), sem filtro
 * de caixa — duplicidade entre caixas também conta.
 */
export function findPossibleDuplicate(
  entries: FinanceEntry[],
  candidate: { amount: number; entry_date: string; description?: string; payment_method?: string },
): FinanceEntry | null {
  const candidateTokens = new Set(descriptionTokens(candidate.description));
  const candidateMethod = normalizePaymentMethod(candidate.payment_method);
  return (
    visibleEntries(entries).find((e) => {
      if (money(e.amount) !== money(candidate.amount)) return false;
      if (e.entry_date !== candidate.entry_date) return false;
      const entryTokens = descriptionTokens(e.description);
      const shared = entryTokens.filter((token) => candidateTokens.has(token));
      // Um token forte basta quando ele é (quase) toda a descrição de um
      // dos lados; senão exige 2 tokens em comum para não gritar à toa.
      const similarDesc =
        shared.length >= 2 ||
        (shared.length === 1 &&
          (candidateTokens.size <= 2 || entryTokens.length <= 2) &&
          shared[0].length >= 4);
      const entryMethod = normalizePaymentMethod(e.payment_method);
      const sameMethod = !!candidateMethod && !!entryMethod && entryMethod === candidateMethod;
      return similarDesc || sameMethod;
    }) ?? null
  );
}

/** Data (YYYY-MM-DD) de um timestamp no fuso America/Sao_Paulo; null se inválido. */
export function spDateOfTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return spToday(date);
}

export interface CashSessionLike {
  operator?: unknown;
  initialAmount?: unknown;
  openedAt?: unknown;
}

/**
 * Sessão de caixa válida SÓ no dia em que foi aberta (America/Sao_Paulo):
 * sessão de ontem, timestamp inválido/futuro, operador vazio ou troco
 * negativo/não-numérico não autoriza finalizar venda hoje.
 */
export function isCashSessionOpenToday(
  session: CashSessionLike | null | undefined,
  today: string = spToday(),
  now: Date = new Date(),
): boolean {
  if (!session) return false;
  if (typeof session.operator !== "string" || !session.operator.trim()) return false;
  if (typeof session.initialAmount !== "number" || !Number.isFinite(session.initialAmount))
    return false;
  if (session.initialAmount < 0) return false;
  if (typeof session.openedAt !== "string") return false;
  const opened = new Date(session.openedAt);
  if (Number.isNaN(opened.getTime())) return false;
  // Tolerância de relógio de 5 min; abertura "no futuro" é sessão inválida.
  if (opened.getTime() > now.getTime() + 5 * 60_000) return false;
  return spDateOfTimestamp(session.openedAt) === today;
}

/** Link wa.me com texto pronto; com número vai direto para o cliente. */
export function whatsappLink(text: string, whatsapp?: string | null): string {
  return waMeLink(text, whatsapp);
}
