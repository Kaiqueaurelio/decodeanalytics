// Ella Admin Plus — regras puras (sem rede), testáveis.
// A trava real é no servidor: ellaChat só expõe ferramentas de escrita para
// administrador e ellaAdminExecute reconfere o papel em public.user_roles
// antes de executar. Este módulo só classifica ações, resume para confirmação
// e interpreta comandos estruturados locais (modo sem IA / sem custo novo).
import { hasAdministratorAccess, hasStaffAccess } from "@/lib/access";

export { hasAdministratorAccess, hasStaffAccess };

/** Ferramentas que alteram dados: só administrador, sempre com confirmação. */
export const ADMIN_PLUS_MUTATING_ACTIONS = [
  "create_client",
  "update_client",
  "delete_client",
  "create_order",
  "update_order_status",
  "cancel_order",
  "create_quote",
  "create_receivable",
  "update_receivable",
  "delete_receivable",
  "mark_receivable_paid",
  "create_service",
  "update_service",
  "update_service_price",
  "delete_service",
  "add_cash_entry",
  "close_cash",
  "create_pdv_sale",
  "create_reminder",
  "complete_reminder",
  "add_knowledge",
  "update_knowledge",
  "delete_knowledge",
  "set_user_role",
  "update_inventory_quantity",
] as const;

/** Consultas de leitura: equipe interna pode; visitante/comum nunca (rota pública separada). */
export const ADMIN_PLUS_READ_ACTIONS = [
  "list_clients",
  "list_services",
  "list_orders",
  "get_order",
  "list_quotes",
  "list_receivables",
  "list_reminders",
  "dashboard_summary",
  "cash_status",
  "list_cash_entries",
  "sales_today",
  "list_knowledge",
  "list_users",
] as const;

export type AdminPlusAction =
  | (typeof ADMIN_PLUS_MUTATING_ACTIONS)[number]
  | (typeof ADMIN_PLUS_READ_ACTIONS)[number];

const MUTATING = new Set<string>(ADMIN_PLUS_MUTATING_ACTIONS);

export function isMutatingAction(action: string): boolean {
  return MUTATING.has(action);
}

/** Quem pode usar cada ação. Escrita = só administrador. Leitura interna = equipe. */
export function canUseEllaAction(roles: readonly string[], action: string): boolean {
  if (isMutatingAction(action)) return hasAdministratorAccess(roles);
  if ((ADMIN_PLUS_READ_ACTIONS as readonly string[]).includes(action)) {
    // list_users expõe cargos de todo mundo: só administrador.
    if (action === "list_users") return hasAdministratorAccess(roles);
    return hasStaffAccess(roles);
  }
  return false;
}

export function actionsForRoles(roles: readonly string[]): string[] {
  return [...ADMIN_PLUS_READ_ACTIONS, ...ADMIN_PLUS_MUTATING_ACTIONS].filter((action) =>
    canUseEllaAction(roles, action),
  );
}

function brl(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n)
    ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : "valor não informado";
}

function itemsTotal(items: unknown): number {
  if (!Array.isArray(items)) return 0;
  return items.reduce((sum, item) => {
    if (!item || typeof item !== "object") return sum;
    const row = item as { quantity?: unknown; unit_price?: unknown };
    return sum + (Number(row.quantity) || 1) * (Number(row.unit_price) || 0);
  }, 0);
}

function itemsLabel(items: unknown): string {
  if (!Array.isArray(items) || items.length === 0) return "sem itens";
  return items
    .map((item) => {
      const row = (item ?? {}) as {
        description?: unknown;
        quantity?: unknown;
        unit_price?: unknown;
      };
      return `${Number(row.quantity) || 1}x ${String(row.description ?? "item")} (${brl(row.unit_price)})`;
    })
    .join(", ");
}

/** Resumo em português do que será feito, mostrado antes da confirmação. */
export function summarizeAdminAction(action: string, input: Record<string, unknown>): string {
  switch (action) {
    case "create_client":
      return `Cadastrar cliente "${String(input.name ?? "")}"${input.whatsapp ? ` · WhatsApp ${String(input.whatsapp)}` : ""}${input.city ? ` · ${String(input.city)}` : ""}`;
    case "update_client":
      return `Atualizar dados do cliente (${
        Object.keys(input)
          .filter((k) => k !== "id")
          .join(", ") || "sem campos"
      })`;
    case "delete_client":
      return "Excluir um cliente (ação destrutiva)";
    case "create_order":
      return `Criar OS para ${String(input.clientName ?? "cliente informado")}: ${itemsLabel(input.items)} · total ${brl(itemsTotal(input.items))}${input.deadline ? ` · prazo ${String(input.deadline)}` : ""}`;
    case "update_order_status":
      return `Mudar a OS #${String(input.number ?? "?")} para "${String(input.status ?? "")}"`;
    case "cancel_order":
      return `Cancelar a OS #${String(input.number ?? "?")}${input.reason ? ` (${String(input.reason)})` : ""}`;
    case "create_quote":
      return `Criar orçamento para ${String(input.clientName ?? "cliente informado")}: ${itemsLabel(input.items)} · total ${brl(itemsTotal(input.items) - (Number(input.discount) || 0))}`;
    case "create_receivable":
      return `Gerar cobrança de ${brl(input.amount)} para ${String(input.clientName ?? "cliente informado")} com vencimento ${String(input.dueDate ?? "")}`;
    case "update_receivable":
      return `Atualizar cobrança (${
        Object.keys(input)
          .filter((k) => k !== "id")
          .join(", ") || "sem campos"
      })`;
    case "delete_receivable":
      return "Excluir uma cobrança (ação destrutiva)";
    case "mark_receivable_paid":
      return "Marcar cobrança como paga";
    case "create_service":
      return `Criar no catálogo "${String(input.name ?? "")}" (${String(input.category ?? "")}) por ${brl(input.base_price)}`;
    case "update_service":
      return `Atualizar produto/serviço "${String(input.name_query ?? input.name ?? "")}"`;
    case "update_service_price":
      return `Mudar o preço de "${String(input.name ?? "")}" para ${brl(input.newPrice)}`;
    case "delete_service":
      return `${input.soft ? "Desativar" : "Excluir"} produto/serviço "${String(input.name_query ?? "")}"`;
    case "add_cash_entry":
      return `Lançar ${input.type === "saida" ? "saída" : "entrada"} de ${brl(input.amount)} no caixa: ${String(input.description ?? "")}${input.payment_method ? ` via ${String(input.payment_method)}` : ""}`;
    case "close_cash":
      return `Fechar o caixa de ${String(input.date ?? "hoje")} com ${brl(input.counted_cash)} contados`;
    case "create_pdv_sale":
      return `Registrar venda no PDV para ${String(input.clientName ?? "cliente informado")}: ${itemsLabel(input.items)} · total ${brl(itemsTotal(input.items))} via ${String(input.payment_method ?? "dinheiro")}`;
    case "create_reminder":
      return `Criar lembrete "${String(input.title ?? "")}" para ${String(input.dueAt ?? "")}`;
    case "complete_reminder":
      return "Concluir um lembrete";
    case "add_knowledge":
      return `Salvar aprendizado "${String(input.title ?? "")}" (escopo ${String(input.scope ?? "both")})`;
    case "update_knowledge":
      return "Atualizar um aprendizado salvo";
    case "delete_knowledge":
      return "Excluir um aprendizado salvo";
    case "set_user_role":
      return input.active === false
        ? "Remover o acesso de um usuário"
        : `Definir cargo de usuário como "${String(input.role ?? "")}"`;
    case "update_inventory_quantity":
      return `${input.operation === "ajuste" ? "Ajustar" : "Dar entrada de"} ${String(input.quantity ?? "")} un. de "${String(input.name ?? "")}" no estoque`;
    default:
      return `Executar ${action}`;
  }
}

export type LocalCommand =
  | {
      kind: "query";
      action: "cash_status" | "sales_today" | "dashboard_summary" | "list_clients";
      input: Record<string, unknown>;
    }
  | { kind: "mutating"; action: string; input: Record<string, unknown>; summary: string }
  | { kind: "needs_info"; question: string }
  | null;

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function parseMoney(raw: string): number {
  return Number(raw.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0;
}

/**
 * Comandos estruturados locais (sem IA): consultas e cadastros simples.
 * Nunca inventa dado faltante — devolve needs_info perguntando.
 */
export function parseLocalAdminCommand(message: string): LocalCommand {
  const text = message.trim();
  const n = normalize(text);

  if (/\b(saldo|caixa de hoje|como esta o caixa)\b/.test(n)) {
    return { kind: "query", action: "cash_status", input: {} };
  }
  if (/\b(vendas de hoje|vendi hoje|quanto vendi)\b/.test(n)) {
    return { kind: "query", action: "sales_today", input: {} };
  }
  if (/\b(panorama|resumo do dia|dashboard)\b/.test(n)) {
    return { kind: "query", action: "dashboard_summary", input: {} };
  }
  const searchClient = n.match(/\b(?:buscar|procurar|achar) cliente\s+(.+)$/);
  if (searchClient) {
    return { kind: "query", action: "list_clients", input: { search: searchClient[1].trim() } };
  }

  const newClient = text.match(
    /(?:cadastr\w+|adicion\w+|cri\w+)\s+(?:o\s+|a\s+)?cliente\s+([^,]+?)(?:,\s*(?:whatsapp|telefone|celular)\s*([\d\s()+-]+))?$/i,
  );
  if (newClient) {
    const name = newClient[1].trim();
    if (!name) return { kind: "needs_info", question: "Qual é o nome do cliente?" };
    const input: Record<string, unknown> = { name };
    if (newClient[2]) input.whatsapp = newClient[2].replace(/\D/g, "");
    return {
      kind: "mutating",
      action: "create_client",
      input,
      summary: summarizeAdminAction("create_client", input),
    };
  }
  if (/\b(cadastr\w+|adicion\w+|cri\w+)\s+(?:o\s+|a\s+|um\s+|uma\s+)?cliente\b/.test(n)) {
    return {
      kind: "needs_info",
      question: "Qual é o nome do cliente? Se tiver WhatsApp, me passa junto.",
    };
  }

  const cash = text.match(
    /(?:lan[cç]\w*|registr\w+)\s+(?:uma\s+)?(entrada|saida|saída)\s+de\s+r?\$?\s*([\d.,]+)(?:\s+(?:de|para|com)\s+(.+?))?(?:\s+via\s+(pix|dinheiro|credito|crédito|debito|débito|boleto|transferencia|transferência))?$/i,
  );
  if (cash) {
    const amount = parseMoney(cash[2]);
    const description = (cash[3] ?? "").trim();
    if (!amount) return { kind: "needs_info", question: "Qual é o valor do lançamento?" };
    if (!description)
      return { kind: "needs_info", question: "Qual é a descrição desse lançamento?" };
    const method = normalize(cash[4] ?? "");
    const input: Record<string, unknown> = {
      type: normalize(cash[1]) === "saida" ? "saida" : "entrada",
      amount,
      description,
    };
    if (method) input.payment_method = method;
    return {
      kind: "mutating",
      action: "add_cash_entry",
      input,
      summary: summarizeAdminAction("add_cash_entry", input),
    };
  }

  return null;
}

export type CashStatusEntry = {
  type: string;
  amount: number | string;
  payment_method?: string | null;
  category?: string | null;
};

export type CashStatusSummary = {
  total_in: number;
  total_out: number;
  balance: number;
  entries_count: number;
  by_method: Record<string, number>;
};

/**
 * Resumo do caixa do dia, compartilhado entre a ferramenta cash_status e o
 * fallback local sem IA — uma regra só (lançamentos internos __decode_*
 * fora, by_method com sinal). A data (America/Sao_Paulo) quem resolve é o
 * chamador, via spToday de @/lib/finance.
 */
export function summarizeCashStatus(entries: readonly CashStatusEntry[]): CashStatusSummary {
  const rows = entries.filter((entry) => !(entry.category ?? "").startsWith("__decode_"));
  const total_in = rows
    .filter((e) => e.type === "entrada")
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const total_out = rows
    .filter((e) => e.type === "saida")
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const by_method: Record<string, number> = {};
  for (const e of rows) {
    const k = e.payment_method ?? "outro";
    const sign = e.type === "entrada" ? 1 : -1;
    by_method[k] = (by_method[k] ?? 0) + sign * Number(e.amount || 0);
  }
  return {
    total_in,
    total_out,
    balance: total_in - total_out,
    entries_count: rows.length,
    by_method,
  };
}

/** Desfazer disponível após executar (quando dá): apagar o registro criado. */
export const UNDO_DELETE_TABLES: Record<string, string> = {
  create_client: "clients",
  create_service: "services",
  create_receivable: "receivables",
  add_cash_entry: "cash_entries",
  create_reminder: "reminders",
  add_knowledge: "ella_knowledge",
  create_quote: "quotes",
  create_order: "orders",
};

export function undoTableFor(action: string): string | null {
  return UNDO_DELETE_TABLES[action] ?? null;
}
