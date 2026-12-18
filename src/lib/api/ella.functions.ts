import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  generateText,
  tool,
  stepCountIs,
  type FilePart,
  type ImagePart,
  type UserModelMessage,
} from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json, TablesUpdate } from "@/integrations/supabase/types";
import { isRecord } from "@/lib/utils";
import { z } from "zod";
import { resolveNvidiaFallbackModel, resolveNvidiaModel } from "@/lib/ai-gateway.server";
import {
  ADMIN_SYSTEM_PROMPT,
  STATUS_ENUM,
  resolveClientId,
} from "./ella.helpers.server";
import { classifyAiError, logAiEvent, newTraceId } from "./ai-logs.server";
import { inferCatalogCategory, imagePathFor } from "@/lib/catalog-images";
import { spToday } from "@/lib/finance";
import { ELLA_OUT_OF_SCOPE_RESPONSE, isDecodeScopeMessage } from "@/lib/ella-scope";
import {
  canUseEllaAction,
  hasAdministratorAccess,
  hasStaffAccess,
  isMutatingAction,
  parseLocalAdminCommand,
  summarizeAdminAction,
  summarizeCashStatus,
  undoTableFor,
} from "@/lib/ella-admin";

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(4000),
});

const AttachmentSchema = z.object({
  name: z.string().max(180),
  mimeType: z.string().max(120),
  dataBase64: z.string().max(12_000_000),
});

const InputSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  conversationHistory: z.array(MessageSchema).max(20).optional(),
  attachments: z.array(AttachmentSchema).max(5).optional(),
});

function escapeIlikePattern(value: string) {
  return value.slice(0, 120).replace(/[\\%_]/g, "\\$&");
}

function normalizeText(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function toNumber(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const clean = String(value ?? "0")
    .replace(/[^\d,.-]/g, "")
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");
  return Number(clean) || 0;
}

function buildServiceDescription(name: string, category: string, custom?: string) {
  if (custom?.trim()) return custom.trim();
  const descriptions: Record<string, string> = {
    Cartões:
      "Material impresso para apresentação profissional da marca, com acabamento de qualidade e produção sob demanda.",
    Panfletos:
      "Impresso promocional para divulgar ofertas, eventos e serviços com boa leitura e impacto visual.",
    Adesivos:
      "Adesivo personalizado para identificação, embalagem, decoração ou campanhas promocionais.",
    Banners:
      "Comunicação visual em lona ou material similar para loja, evento, fachada ou ação promocional.",
    Canecas: "Produto personalizado para presente, brinde corporativo ou venda com arte aplicada.",
    Camisetas: "Vestuário personalizado para equipe, evento, uniforme ou ação de marca.",
    Embalagens:
      "Solução de embalagem personalizada para valorizar o produto e reforçar a identidade visual.",
    Plotagem: "Impressão técnica ou visual em grande formato para projetos, plantas e comunicação.",
    Brindes:
      "Item personalizado para ações promocionais, relacionamento com clientes e lembranças de marca.",
  };
  return (
    descriptions[category] ||
    `${name} personalizado produzido pela Decode Analytics — Design & Soluções.`
  );
}

// Tool inputs (zod-validated) and outputs (Supabase rows / plain objects) are
// JSON-serializable by construction; Json keeps the server-fn return serializable.
type ToolActivity = { name: string; input: Json; output: Json };

// inventory_items / inventory_movements exist in the database but are absent
// from the generated types; extend Database locally instead of editing types.ts.
type InventoryItemRow = {
  id: string;
  service_id: string | null;
  name: string;
  sku: string | null;
  unit: string;
  current_quantity: number;
  min_quantity: number;
  cost_price: number;
  location: string | null;
  notes: string | null;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
type InventoryItemInsert = {
  id?: string;
  service_id?: string | null;
  name: string;
  sku?: string | null;
  unit?: string;
  current_quantity?: number;
  min_quantity?: number;
  cost_price?: number;
  location?: string | null;
  notes?: string | null;
  active?: boolean;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
};
type InventoryItemUpdate = Partial<InventoryItemInsert>;
type InventoryMovementRow = {
  id: string;
  inventory_item_id: string;
  type: "entrada" | "saida" | "ajuste";
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string | null;
  reference: string | null;
  created_by: string | null;
  created_at: string;
};
type InventoryMovementInsert = {
  id?: string;
  inventory_item_id: string;
  type: "entrada" | "saida" | "ajuste";
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  reason?: string | null;
  reference?: string | null;
  created_by?: string | null;
  created_at?: string;
};
type DatabaseWithInventory = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      inventory_items: {
        Row: InventoryItemRow;
        Insert: InventoryItemInsert;
        Update: InventoryItemUpdate;
        Relationships: [];
      };
      inventory_movements: {
        Row: InventoryMovementRow;
        Insert: InventoryMovementInsert;
        Update: Partial<InventoryMovementInsert>;
        Relationships: [];
      };
    };
  };
};

type PendingAction = { action: string; input: Record<string, Json>; summary: string };

/**
 * Caixa do dia (ferramenta cash_status e fallback local usam o mesmo
 * caminho): data padrão em America/Sao_Paulo e erro de leitura propagado —
 * nunca um saldo zerado fingindo que o dia está vazio.
 */
async function fetchCashStatus(supabase: SupabaseClient<Database>, date?: string) {
  const day = date ?? spToday();
  const [entriesRes, closureRes] = await Promise.all([
    supabase
      .from("cash_entries")
      .select("type,amount,payment_method,category")
      .eq("entry_date", day),
    supabase.from("cash_closures").select("*").eq("closure_date", day).maybeSingle(),
  ]);
  if (entriesRes.error) return { error: entriesRes.error.message };
  if (closureRes.error) return { error: closureRes.error.message };
  return {
    date: day,
    ...summarizeCashStatus(entriesRes.data ?? []),
    closed: !!closureRes.data,
    closure: closureRes.data ?? null,
  };
}

async function ellaLocalFallback({
  message,
  supabase,
  userId,
  isAdmin,
}: {
  message: string;
  supabase: SupabaseClient<Database>;
  userId: string;
  isAdmin: boolean;
}) {
  const text = message.trim();
  const normalized = normalizeText(text);
  const inventoryDb = supabase as unknown as SupabaseClient<DatabaseWithInventory>;
  const toolActivity: ToolActivity[] = [];

  const pushTool = (name: string, input: unknown, output: unknown) => {
    toolActivity.push({ name, input: input as Json, output: output as Json });
    return output;
  };
  const pendingActions: PendingAction[] = [];
  const queuePending = (action: string, input: Record<string, unknown>) => {
    const pending: PendingAction = {
      action,
      input: input as Record<string, Json>,
      summary: summarizeAdminAction(action, input),
    };
    pendingActions.push(pending);
    pushTool(action, input, { status: "pending_confirmation", ...pending });
    return {
      response: `Preparei, mas ainda não salvei: ${pending.summary}. Confirme no botão abaixo para eu executar.`,
      toolActivity,
      pendingActions,
    };
  };
  const local = parseLocalAdminCommand(text);
  if (local?.kind === "needs_info") {
    return { pendingActions, response: local.question, toolActivity };
  }
  if (local?.kind === "mutating") {
    if (!isAdmin) {
      return {
        response:
          "Essa é uma função Ella Admin Plus, só para administrador. Posso ajudar com consultas da equipe.",
        toolActivity,
        pendingActions,
      };
    }
    return queuePending(local.action, local.input);
  }
  if (local?.kind === "query" && local.action === "cash_status") {
    const status = await fetchCashStatus(supabase);
    pushTool("cash_status", {}, status);
    if ("error" in status) {
      return {
        response: `Não consegui consultar o caixa de hoje: ${status.error}`,
        toolActivity,
        pendingActions,
      };
    }
    const money = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
    return {
      response:
        status.entries_count === 0
          ? `Caixa de hoje (${status.date}): ainda não há lançamentos hoje, então o saldo do dia está em ${money(0)} (entradas ${money(status.total_in)}, saídas ${money(status.total_out)}). Isso é só o movimento de hoje, não o saldo acumulado. ` +
            (status.closed ? "O dia já foi fechado." : "O dia ainda está aberto.")
          : `Caixa de hoje (${status.date}): entraram ${money(status.total_in)}, ` +
            `saíram ${money(status.total_out)}, saldo do dia ${money(status.balance)} ` +
            `em ${status.entries_count} lançamento(s). ` +
            (status.closed ? "O dia já foi fechado." : "O dia ainda está aberto."),
      toolActivity,
      pendingActions,
    };
  }
  if (local?.kind === "query" && local.action === "sales_today") {
    const today = spToday();
    const { data, error } = await supabase
      .from("cash_entries")
      .select("amount,category")
      .eq("entry_date", today)
      .eq("type", "entrada");
    const rows = (data ?? []).filter((r) => !(r.category ?? "").startsWith("__decode_"));
    const total = rows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    pushTool("sales_today", {}, error ? { error: error.message } : { total, count: rows.length });
    return {
      response: error
        ? `Não consegui consultar as vendas de hoje: ${error.message}`
        : `Hoje entraram R$ ${total.toFixed(2)} em ${rows.length} lançamento(s) de caixa.`,
      toolActivity,
      pendingActions,
    };
  }

  if (/panorama|resumo|dashboard|faturamento|ativas|pendentes/.test(normalized)) {
    const [ordersRes, recRes] = await Promise.all([
      supabase
        .from("orders")
        .select("id,production_status,total,paid,created_at")
        .not("production_status", "in", "(entregue,cancelado)"),
      supabase.from("receivables").select("amount,status").eq("status", "pendente"),
    ]);
    if (ordersRes.error)
      return {
        pendingActions,
        response: `Não consegui consultar OS: ${ordersRes.error.message}`,
        toolActivity,
      };
    if (recRes.error)
      return {
        response: `Não consegui consultar cobranças: ${recRes.error.message}`,
        toolActivity,
        pendingActions,
      };
    const activeOrders = ordersRes.data?.length ?? 0;
    const pendingReceivables =
      recRes.data?.reduce((sum, row) => sum + Number(row.amount || 0), 0) ?? 0;
    pushTool("dashboard_summary", {}, { activeOrders, pendingReceivables });
    return {
      response: `Estou em modo básico de automação, mas consegui consultar: ${activeOrders} OS ativas e R$ ${pendingReceivables.toFixed(2)} em cobranças pendentes.`,
      toolActivity,
      pendingActions,
    };
  }

  if (
    /os|ordem|pedido/.test(normalized) &&
    /listar|liste|producao|produção|ativas/.test(normalized)
  ) {
    const { data, error } = await supabase
      .from("orders")
      .select("number,title,total,production_status,deadline,clients(name)")
      .not("production_status", "in", "(entregue,cancelado)")
      .order("created_at", { ascending: false })
      .limit(10);
    pushTool(
      "list_orders",
      { limit: 10 },
      error ? { error: error.message } : { orders: data ?? [] },
    );
    if (error)
      return {
        pendingActions,
        response: `Não consegui listar as OS: ${error.message}`,
        toolActivity,
      };
    const lines = (data ?? [])
      .map((order) => `#${order.number} - ${order.title || "OS"} (${order.production_status})`)
      .join("\n");
    return {
      pendingActions,
      response: lines ? `OS ativas:\n${lines}` : "Não encontrei OS ativas.",
      toolActivity,
    };
  }

  const priceMatch = text.match(
    /(?:preco|preço|valor).+?(?:de|do|da)\s+(.+?)\s+(?:para|por)\s+r?\$?\s*([\d.,]+)/i,
  );
  if (priceMatch) {
    const name = priceMatch[1].trim();
    const newPrice = toNumber(priceMatch[2]);
    const { data: found } = await supabase
      .from("services")
      .select("id,name")
      .ilike("name", `%${escapeIlikePattern(name)}%`)
      .limit(1)
      .maybeSingle();
    if (!found)
      return { pendingActions, response: `Não encontrei "${name}" no catálogo.`, toolActivity };
    if (!isAdmin)
      return {
        pendingActions,
        response: "Mudar preço é função Ella Admin Plus, só para administrador.",
        toolActivity,
      };
    return queuePending("update_service_price", { name: found.name, newPrice });
  }

  const createProductMatch = text.match(
    /(?:crie|criar|cadastre|cadastrar|adicione|adicionar)\s+(?:um\s+|uma\s+)?(?:produto|servico|serviço)?\s*([^,.]+?)(?:\s+(?:por|preco|preço|valor)\s*r?\$?\s*([\d.,]+))?(?:,|\s|$)/i,
  );
  if (createProductMatch && /(produto|servico|serviço|preco|preço|valor)/i.test(text)) {
    const name = createProductMatch[1].trim();
    const category = inferCatalogCategory(name);
    const description = buildServiceDescription(name, category);
    const payload = {
      name,
      category,
      description,
      short_description: description,
      base_price: toNumber(createProductMatch[2] ?? 0),
      unit: "un",
      image_url: imagePathFor(category, name),
      active: true,
    };
    if (!isAdmin)
      return {
        pendingActions,
        response: "Criar produto é função Ella Admin Plus, só para administrador.",
        toolActivity,
      };
    return queuePending("create_service", payload);
  }

  const quantityMatch = normalized.match(
    /(?:adicione|adicionar|dar entrada|entrada|coloque|ajuste|ajustar|atualize|atualizar)\s+(\d+(?:[,.]\d+)?)\s+(?:unidades?\s+de\s+|un\s+de\s+|de\s+)?(.+?)(?:\s+(?:no|na|em)\s+estoque)?$/i,
  );
  if (
    quantityMatch &&
    /estoque|entrada|adicione|adicionar|ajuste|atualize|atualizar|coloque/.test(normalized)
  ) {
    if (!isAdmin)
      return {
        pendingActions,
        response: "Mexer no estoque é função Ella Admin Plus, só para administrador.",
        toolActivity,
      };
    const quantity = toNumber(quantityMatch[1]);
    const name = quantityMatch[2].replace(/\s+(no|na|em)\s+estoque$/i, "").trim();
    const operation = /ajuste|ajustar|atualize|atualizar/.test(normalized) ? "ajuste" : "entrada";
    return queuePending("update_inventory_quantity", { name, quantity, operation });
  }

  return {
    response:
      "Estou em modo básico agora. Consigo comandos diretos como: saldo do caixa, vendas de hoje, buscar cliente, cadastrar cliente e mexer no estoque. Tenta de novo em instantes para o modo completo.",
    toolActivity,
    pendingActions,
  };
}

// Ferramentas reais da Ella interna. Quem pode usar cada uma é decidido por
// canUseEllaAction (escrita só administrador); aqui ficam só os executores,
// sempre com a sessão do chamador — RLS continua valendo.
function buildEllaTools(supabase: SupabaseClient<Database>, userId: string, isAdmin: boolean) {
  return {
    list_clients: tool({
      description: "Lista clientes, opcionalmente filtrando por trecho do nome.",
      inputSchema: z.object({
        search: z.string().max(100).optional(),
        limit: z.number().int().min(1).max(30).optional(),
      }),
      execute: async ({ search, limit }) => {
        let q = supabase.from("clients").select("id,name,whatsapp,email,city").order("name");
        if (search) q = q.ilike("name", `%${escapeIlikePattern(search)}%`);
        const { data, error } = await q.limit(limit ?? 20);
        if (error) return { error: error.message };
        return { clients: data ?? [] };
      },
    }),
    create_client: tool({
      description: "Cria um cliente novo.",
      inputSchema: z.object({
        name: z.string(),
        whatsapp: z.string().optional(),
        email: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: async (input) => {
        const { data, error } = await supabase
          .from("clients")
          .insert({ ...input, created_by: userId })
          .select("id,name")
          .single();
        if (error) return { error: error.message };
        return { success: true, client: data };
      },
    }),
    list_services: tool({
      description: "Lista serviços/produtos do catálogo. Filtro opcional por nome/categoria.",
      inputSchema: z.object({ search: z.string().optional() }),
      execute: async ({ search }) => {
        let q = supabase
          .from("services")
          .select("id,name,category,base_price,unit,active")
          .eq("active", true)
          .order("name");
        const safeSearch = (search ?? "")
          .normalize("NFKC")
          .replace(/[^\p{L}\p{N}\s-]/gu, "")
          .trim()
          .slice(0, 80);
        if (safeSearch) q = q.or(`name.ilike.%${safeSearch}%,category.ilike.%${safeSearch}%`);
        const { data, error } = await q.limit(30);
        if (error) return { error: error.message };
        return { services: data ?? [] };
      },
    }),
    update_service_price: tool({
      description: "Atualiza o preço base de um serviço pelo nome (busca aproximada).",
      inputSchema: z.object({ name: z.string(), newPrice: z.number() }),
      execute: async ({ name, newPrice }) => {
        const { data: found } = await supabase
          .from("services")
          .select("id,name")
          .ilike("name", `%${escapeIlikePattern(name)}%`)
          .limit(1)
          .maybeSingle();
        if (!found) return { error: `Serviço "${name}" não encontrado` };
        const { error } = await supabase
          .from("services")
          .update({ base_price: newPrice })
          .eq("id", found.id);
        if (error) return { error: error.message };
        return { success: true, service: found.name, newPrice };
      },
    }),
    list_orders: tool({
      description: "Lista OS. Filtro por status e limite.",
      inputSchema: z.object({
        status: z.enum(STATUS_ENUM).optional(),
        limit: z.number().optional(),
      }),
      execute: async ({ status, limit }) => {
        let q = supabase
          .from("orders")
          .select(
            "id,number,title,total,paid,production_status,payment_status,deadline,clients(name)",
          )
          .order("created_at", { ascending: false });
        if (status) q = q.eq("production_status", status);
        const { data, error } = await q.limit(limit ?? 20);
        if (error) return { error: error.message };
        return { orders: data ?? [] };
      },
    }),
    get_order: tool({
      description: "Detalhes de uma OS pelo número.",
      inputSchema: z.object({ number: z.number() }),
      execute: async ({ number }) => {
        const { data, error } = await supabase
          .from("orders")
          .select(
            "*,clients(name,whatsapp,email),order_items(description,quantity,unit_price,subtotal)",
          )
          .eq("number", number)
          .maybeSingle();
        if (error) return { error: error.message };
        if (!data) return { error: `OS #${number} não encontrada` };
        // Nunca envie credenciais de desbloqueio nem custo de aquisição interno ao provedor de IA.
        let safeTechnicalData: unknown = data.technical_data;
        if (data.technical_data && typeof data.technical_data === "object") {
          const safeTechnical: Record<string, unknown> = { ...data.technical_data };
          delete safeTechnical.password;
          delete safeTechnical.pattern;
          safeTechnical.parts = Array.isArray(safeTechnical.parts)
            ? safeTechnical.parts.map((part: unknown) => {
                if (!isRecord(part)) return {};
                const { cost_price: _internalCost, ...customerSafePart } = part;
                return customerSafePart;
              })
            : [];
          safeTechnicalData = safeTechnical;
        }
        return { order: { ...data, technical_data: safeTechnicalData } };
      },
    }),
    create_order: tool({
      description:
        "Cria uma OS. Informe clientId OU clientName (para busca aproximada). Itens com descrição, quantidade e preço unitário.",
      inputSchema: z.object({
        clientId: z.string().uuid().optional(),
        clientName: z.string().optional(),
        title: z.string().optional(),
        description: z.string().optional(),
        items: z
          .array(
            z.object({
              description: z.string(),
              quantity: z.number().default(1),
              unit_price: z.number(),
            }),
          )
          .min(1),
        deadline: z.string().optional().describe("YYYY-MM-DD"),
        urgent: z.boolean().optional(),
        notes: z.string().optional(),
      }),
      execute: async (input) => {
        const clientId = await resolveClientId(supabase, input.clientId, input.clientName);
        if (!clientId)
          return {
            error: `Cliente "${input.clientName ?? ""}" não encontrado. Crie primeiro com create_client.`,
          };
        const total = input.items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
        const { data: order, error } = await supabase
          .from("orders")
          .insert({
            client_id: clientId,
            title: input.title,
            description: input.description,
            deadline: input.deadline ?? null,
            urgent: input.urgent ?? false,
            client_notes: input.notes,
            total,
            created_by: userId,
            attendant_id: userId,
          })
          .select("id,number,total")
          .single();
        if (error) return { error: error.message };
        const rows = input.items.map((i) => ({
          order_id: order.id,
          description: i.description,
          quantity: i.quantity,
          unit_price: i.unit_price,
          subtotal: i.quantity * i.unit_price,
        }));
        const { error: itemsErr } = await supabase.from("order_items").insert(rows);
        if (itemsErr) return { error: itemsErr.message };
        return { success: true, order: { number: order.number, total: order.total } };
      },
    }),
    update_order_status: tool({
      description: "Atualiza o status de produção de uma OS pelo número.",
      inputSchema: z.object({
        number: z.number(),
        status: z.enum(STATUS_ENUM),
        activity: z.string().optional(),
      }),
      execute: async ({ number, status, activity }) => {
        const patch: TablesUpdate<"orders"> = { production_status: status };
        if (activity) patch.current_activity = activity;
        const { data, error } = await supabase
          .from("orders")
          .update(patch)
          .eq("number", number)
          .select("number,production_status")
          .maybeSingle();
        if (error) return { error: error.message };
        if (!data) return { error: `OS #${number} não encontrada` };
        return { success: true, order: data };
      },
    }),
    create_receivable: tool({
      description: "Gera uma cobrança para um cliente. Pode vincular a uma OS pelo número.",
      inputSchema: z.object({
        clientId: z.string().uuid().optional(),
        clientName: z.string().optional(),
        orderNumber: z.number().optional(),
        amount: z.number(),
        dueDate: z.string().describe("YYYY-MM-DD"),
        notes: z.string().optional(),
      }),
      execute: async ({ clientId, clientName, orderNumber, amount, dueDate, notes }) => {
        let cId = await resolveClientId(supabase, clientId, clientName);
        let orderId: string | null = null;
        if (orderNumber) {
          const { data: o } = await supabase
            .from("orders")
            .select("id,client_id")
            .eq("number", orderNumber)
            .maybeSingle();
          if (o) {
            orderId = o.id;
            cId = cId ?? o.client_id;
          }
        }
        if (!cId) return { error: "Cliente não localizado." };
        const { data, error } = await supabase
          .from("receivables")
          .insert({ client_id: cId, order_id: orderId, amount, due_date: dueDate, notes })
          .select("id,amount,due_date,status")
          .single();
        if (error) return { error: error.message };
        return { success: true, receivable: data };
      },
    }),
    list_receivables: tool({
      description: "Lista contas a receber. Filtro por status.",
      inputSchema: z.object({
        status: z.enum(["pendente", "pago", "vencido", "cancelado"]).optional(),
      }),
      execute: async ({ status }) => {
        let q = supabase
          .from("receivables")
          .select("id,amount,due_date,status,clients(name),orders(number)")
          .order("due_date", { ascending: true });
        if (status) q = q.eq("status", status);
        const { data, error } = await q.limit(30);
        if (error) return { error: error.message };
        return { receivables: data ?? [] };
      },
    }),
    mark_receivable_paid: tool({
      description: "Marca cobrança como paga.",
      inputSchema: z.object({ id: z.string().uuid() }),
      execute: async ({ id }) => {
        const { error } = await supabase
          .from("receivables")
          .update({ status: "pago", paid_at: new Date().toISOString() })
          .eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    create_reminder: tool({
      description: "Cria um lembrete pessoal para o usuário atual.",
      inputSchema: z.object({
        title: z.string(),
        dueAt: z.string().describe("ISO 8601 no fuso America/Sao_Paulo"),
        notes: z.string().optional(),
        orderNumber: z.number().optional(),
        clientName: z.string().optional(),
      }),
      execute: async ({ title, dueAt, notes, orderNumber, clientName }) => {
        let related_order_id: string | null = null;
        let related_client_id: string | null = null;
        if (orderNumber) {
          const { data } = await supabase
            .from("orders")
            .select("id")
            .eq("number", orderNumber)
            .maybeSingle();
          related_order_id = data?.id ?? null;
        }
        if (clientName) {
          related_client_id = await resolveClientId(supabase, null, clientName);
        }
        const { data, error } = await supabase
          .from("reminders")
          .insert({
            user_id: userId,
            title,
            notes,
            due_at: dueAt,
            related_order_id,
            related_client_id,
          })
          .select("id,title,due_at")
          .single();
        if (error) return { error: error.message };
        return { success: true, reminder: data };
      },
    }),
    list_reminders: tool({
      description: "Lista lembretes do usuário. onlyPending pula os já concluídos.",
      inputSchema: z.object({ onlyPending: z.boolean().optional() }),
      execute: async ({ onlyPending }) => {
        let q = supabase
          .from("reminders")
          .select("id,title,notes,due_at,done")
          .order("due_at", { ascending: true });
        if (onlyPending) q = q.eq("done", false);
        const { data, error } = await q.limit(30);
        if (error) return { error: error.message };
        return { reminders: data ?? [] };
      },
    }),
    complete_reminder: tool({
      description: "Marca lembrete como concluído.",
      inputSchema: z.object({ id: z.string().uuid() }),
      execute: async ({ id }) => {
        const { error } = await supabase.from("reminders").update({ done: true }).eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    dashboard_summary: tool({
      description: "Panorama rápido: OS ativas, cobranças pendentes, faturamento do mês.",
      inputSchema: z.object({}),
      execute: async () => {
        const [ordersRes, recRes] = await Promise.all([
          supabase
            .from("orders")
            .select("id,production_status,total,paid,created_at")
            .not("production_status", "in", "(entregue,cancelado)"),
          supabase.from("receivables").select("amount,status").eq("status", "pendente"),
        ]);
        const active = ordersRes.data?.length ?? 0;
        const pending = recRes.data?.reduce((s, r) => s + Number(r.amount), 0) ?? 0;
        const startMonth = new Date();
        startMonth.setDate(1);
        startMonth.setHours(0, 0, 0, 0);
        const { data: monthOrders } = await supabase
          .from("orders")
          .select("total")
          .gte("created_at", startMonth.toISOString());
        const revenue = monthOrders?.reduce((s, o) => s + Number(o.total), 0) ?? 0;
        return { activeOrders: active, pendingReceivables: pending, monthRevenue: revenue };
      },
    }),
    add_knowledge: tool({
      description:
        "Salva um aprendizado/treinamento da Ella (informações sobre a gráfica, produtos, políticas, respostas prontas). scope: 'admin' (só interno), 'public' (só clientes), 'both' (ambos).",
      inputSchema: z.object({
        title: z.string(),
        content: z.string(),
        scope: z.enum(["admin", "public", "both"]).default("both"),
        tags: z.array(z.string()).optional(),
      }),
      execute: async ({ title, content, scope, tags }) => {
        const { data, error } = await supabase
          .from("ella_knowledge")
          .insert({ title, content, scope, tags: tags ?? [], created_by: userId })
          .select("id,title,scope")
          .single();
        if (error) return { error: error.message };
        return { success: true, knowledge: data };
      },
    }),
    list_knowledge: tool({
      description:
        "Lista aprendizados salvos. Filtra por scope e/ou busca textual em título/conteúdo.",
      inputSchema: z.object({
        scope: z.enum(["admin", "public", "both"]).optional(),
        search: z.string().optional(),
      }),
      execute: async ({ scope, search }) => {
        // RLS is the final boundary; enforce the same visibility in the tool
        // so a non-admin cannot ask Ella to search internal-only knowledge.
        if (!isAdmin && scope === "admin") return { knowledge: [] };

        let q = supabase
          .from("ella_knowledge")
          .select("id,title,content,scope,tags,updated_at")
          .order("updated_at", { ascending: false });

        if (isAdmin) {
          if (scope) q = q.eq("scope", scope);
        } else if (scope) {
          q = q.eq("scope", scope);
        } else {
          q = q.in("scope", ["public", "both"]);
        }

        const safeSearch = (search ?? "")
          .normalize("NFKC")
          .replace(/[^\\p{L}\\p{N}\\s-]/gu, "")
          .trim()
          .slice(0, 100);
        if (safeSearch) {
          q = q.or(`title.ilike.%${safeSearch}%,content.ilike.%${safeSearch}%`);
        }

        const { data, error } = await q.limit(30);
        if (error) return { error: "Não foi possível pesquisar a base de conhecimento." };
        return { knowledge: data ?? [] };
      },
    }),
    update_knowledge: tool({
      description: "Atualiza um aprendizado pelo id.",
      inputSchema: z.object({
        id: z.string().uuid(),
        title: z.string().optional(),
        content: z.string().optional(),
        scope: z.enum(["admin", "public", "both"]).optional(),
        tags: z.array(z.string()).optional(),
      }),
      execute: async ({ id, title, content, scope, tags }) => {
        const patch: TablesUpdate<"ella_knowledge"> = {};
        if (title !== undefined) patch.title = title;
        if (content !== undefined) patch.content = content;
        if (scope !== undefined) patch.scope = scope;
        if (tags !== undefined) patch.tags = tags;
        const { error } = await supabase.from("ella_knowledge").update(patch).eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    delete_knowledge: tool({
      description: "Remove um aprendizado pelo id.",
      inputSchema: z.object({ id: z.string().uuid() }),
      execute: async ({ id }) => {
        const { error } = await supabase.from("ella_knowledge").delete().eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    update_client: tool({
      description: "Atualiza dados de um cliente pelo id.",
      inputSchema: z.object({
        id: z.string().uuid(),
        name: z.string().optional(),
        whatsapp: z.string().optional(),
        email: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: async ({ id, name, whatsapp, email, address, city, notes }) => {
        const patch: TablesUpdate<"clients"> = {};
        if (name !== undefined) patch.name = name;
        if (whatsapp !== undefined) patch.whatsapp = whatsapp;
        if (email !== undefined) patch.email = email;
        if (address !== undefined) patch.address = address;
        if (city !== undefined) patch.city = city;
        if (notes !== undefined) patch.notes = notes;
        const { error } = await supabase.from("clients").update(patch).eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    delete_client: tool({
      description: "Exclui um cliente pelo id. Ação destrutiva — só use após confirmação.",
      inputSchema: z.object({ id: z.string().uuid() }),
      execute: async ({ id }) => {
        const { error } = await supabase.from("clients").delete().eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    cancel_order: tool({
      description: "Cancela uma OS pelo número (marca como 'cancelado').",
      inputSchema: z.object({ number: z.number(), reason: z.string().optional() }),
      execute: async ({ number, reason }) => {
        const { data, error } = await supabase
          .from("orders")
          .update({
            production_status: "cancelado",
            current_activity: reason ? `Cancelado: ${reason}` : "Cancelado",
          })
          .eq("number", number)
          .select("number")
          .maybeSingle();
        if (error) return { error: error.message };
        if (!data) return { error: `OS #${number} não encontrada` };
        return { success: true };
      },
    }),
    delete_receivable: tool({
      description: "Exclui uma cobrança pelo id. Ação destrutiva.",
      inputSchema: z.object({ id: z.string().uuid() }),
      execute: async ({ id }) => {
        const { error } = await supabase.from("receivables").delete().eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    update_receivable: tool({
      description: "Atualiza valor, vencimento ou status de uma cobrança.",
      inputSchema: z.object({
        id: z.string().uuid(),
        amount: z.number().optional(),
        dueDate: z.string().optional().describe("YYYY-MM-DD"),
        status: z.enum(["pendente", "pago", "vencido", "cancelado"]).optional(),
        notes: z.string().optional(),
      }),
      execute: async ({ id, dueDate, amount, status, notes }) => {
        const patch: TablesUpdate<"receivables"> = {};
        if (amount !== undefined) patch.amount = amount;
        if (status !== undefined) patch.status = status;
        if (notes !== undefined) patch.notes = notes;
        if (dueDate) patch.due_date = dueDate;
        const { error } = await supabase.from("receivables").update(patch).eq("id", id);
        if (error) return { error: error.message };
        return { success: true };
      },
    }),
    list_users: tool({
      description: "Lista usuários do sistema com seu cargo e status de acesso.",
      inputSchema: z.object({}),
      execute: async () => {
        const [{ data: profiles, error }, { data: roleRows }] = await Promise.all([
          supabase.from("profiles").select("id,name:full_name,email").order("full_name"),
          supabase.from("user_roles").select("user_id,role"),
        ]);
        if (error) return { error: error.message };
        return {
          users: (profiles ?? []).map((profile) => ({
            ...profile,
            roles: (roleRows ?? []).filter((r) => r.user_id === profile.id).map((r) => r.role),
          })),
        };
      },
    }),
    set_user_role: tool({
      description:
        "Define o cargo de um usuário. Cargos suportados: administrador, atendente, producao ou financeiro. active=false remove o acesso.",
      inputSchema: z.object({
        userId: z.string().uuid(),
        role: z.enum(["administrador", "atendente", "producao", "financeiro"]),
        active: z.boolean().optional(),
      }),
      execute: async ({ userId: uid, role, active = true }) => {
        const { error: delError } = await supabase.from("user_roles").delete().eq("user_id", uid);
        if (delError) return { error: delError.message };
        if (active) {
          const { error } = await supabase.from("user_roles").insert({ user_id: uid, role });
          if (error) return { error: error.message };
        }
        return { success: true };
      },
    }),
    create_service: tool({
      description:
        "Cria um produto/serviço no catálogo. Categoria obrigatória (ex.: Cartões, Banners, Adesivos). unit padrão 'un'.",
      inputSchema: z.object({
        name: z.string(),
        category: z.string(),
        base_price: z.number(),
        unit: z.string().optional(),
        description: z.string().optional(),
        short_description: z.string().optional(),
        default_deadline_days: z.number().optional(),
        min_quantity: z.number().optional(),
        badge: z.string().optional(),
        slug: z.string().optional(),
        image_url: z.string().optional(),
        active: z.boolean().optional(),
      }),
      execute: async (input) => {
        const { data, error } = await supabase
          .from("services")
          .insert({ ...input })
          .select("id,name,category,base_price")
          .single();
        if (error) return { error: error.message };
        return { success: true, service: data };
      },
    }),
    update_service: tool({
      description: "Atualiza um produto/serviço. Localize pelo id OU pelo nome (busca aproximada).",
      inputSchema: z.object({
        id: z.string().uuid().optional(),
        name_query: z.string().optional(),
        name: z.string().optional(),
        category: z.string().optional(),
        base_price: z.number().optional(),
        unit: z.string().optional(),
        description: z.string().optional(),
        short_description: z.string().optional(),
        default_deadline_days: z.number().optional(),
        min_quantity: z.number().optional(),
        badge: z.string().optional(),
        image_url: z.string().optional(),
        active: z.boolean().optional(),
      }),
      execute: async ({ id, name_query, ...rest }) => {
        let sid = id;
        if (!sid && name_query) {
          const { data: found } = await supabase
            .from("services")
            .select("id")
            .ilike("name", `%${escapeIlikePattern(name_query)}%`)
            .limit(1)
            .maybeSingle();
          sid = found?.id;
        }
        if (!sid) return { error: "Produto não localizado." };
        const patch: TablesUpdate<"services"> = {};
        if (rest.name !== undefined) patch.name = rest.name;
        if (rest.category !== undefined) patch.category = rest.category;
        if (rest.base_price !== undefined) patch.base_price = rest.base_price;
        if (rest.unit !== undefined) patch.unit = rest.unit;
        if (rest.description !== undefined) patch.description = rest.description;
        if (rest.short_description !== undefined) patch.short_description = rest.short_description;
        if (rest.default_deadline_days !== undefined)
          patch.default_deadline_days = rest.default_deadline_days;
        if (rest.min_quantity !== undefined) patch.min_quantity = rest.min_quantity;
        if (rest.badge !== undefined) patch.badge = rest.badge;
        if (rest.image_url !== undefined) patch.image_url = rest.image_url;
        if (rest.active !== undefined) patch.active = rest.active;
        const { error } = await supabase.from("services").update(patch).eq("id", sid);
        if (error) return { error: error.message };
        return { success: true, id: sid };
      },
    }),
    delete_service: tool({
      description:
        "Remove um produto/serviço. Ação destrutiva — confirme antes. Use soft delete (active=false) quando o produto já foi usado em OS.",
      inputSchema: z.object({
        id: z.string().uuid().optional(),
        name_query: z.string().optional(),
        soft: z.boolean().optional(),
      }),
      execute: async ({ id, name_query, soft }) => {
        let sid = id;
        if (!sid && name_query) {
          const { data: found } = await supabase
            .from("services")
            .select("id")
            .ilike("name", `%${escapeIlikePattern(name_query)}%`)
            .limit(1)
            .maybeSingle();
          sid = found?.id;
        }
        if (!sid) return { error: "Produto não localizado." };
        if (soft) {
          const { error } = await supabase.from("services").update({ active: false }).eq("id", sid);
          if (error) return { error: error.message };
          return { success: true, mode: "soft" };
        }
        const { error } = await supabase.from("services").delete().eq("id", sid);
        if (error) {
          // Fallback pra soft se houver FK
          await supabase.from("services").update({ active: false }).eq("id", sid);
          return { success: true, mode: "soft_fallback", note: error.message };
        }
        return { success: true, mode: "hard" };
      },
    }),
    add_cash_entry: tool({
      description:
        "Lança entrada ou saída no caixa. type='entrada' (recebimento) ou 'saida' (despesa). Opcional vincular a order/receivable.",
      inputSchema: z.object({
        type: z.enum(["entrada", "saida"]),
        amount: z.number().positive(),
        description: z.string(),
        category: z.string().optional(),
        payment_method: z
          .enum(["dinheiro", "pix", "credito", "debito", "boleto", "transferencia", "outro"])
          .optional(),
        entry_date: z.string().optional().describe("YYYY-MM-DD — padrão: hoje"),
        orderNumber: z.number().optional(),
        clientName: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: async ({
        type,
        amount,
        description,
        category,
        payment_method,
        entry_date,
        orderNumber,
        clientName,
        notes,
      }) => {
        let order_id: string | null = null;
        let client_id: string | null = null;
        if (orderNumber) {
          const { data: o } = await supabase
            .from("orders")
            .select("id,client_id")
            .eq("number", orderNumber)
            .maybeSingle();
          if (o) {
            order_id = o.id;
            client_id = o.client_id;
          }
        }
        if (!client_id && clientName) {
          client_id = await resolveClientId(supabase, null, clientName);
        }
        const { data, error } = await supabase
          .from("cash_entries")
          .insert({
            type,
            amount,
            description,
            category,
            payment_method,
            entry_date: entry_date ?? new Date().toISOString().slice(0, 10),
            order_id,
            client_id,
            notes,
            created_by: userId,
          })
          .select("id,type,amount,entry_date")
          .single();
        if (error) return { error: error.message };
        return { success: true, entry: data };
      },
    }),
    list_cash_entries: tool({
      description: "Lista lançamentos de caixa de um período. Padrão: hoje.",
      inputSchema: z.object({
        from: z.string().optional().describe("YYYY-MM-DD"),
        to: z.string().optional().describe("YYYY-MM-DD"),
        type: z.enum(["entrada", "saida"]).optional(),
      }),
      execute: async ({ from, to, type }) => {
        const today = new Date().toISOString().slice(0, 10);
        let q = supabase
          .from("cash_entries")
          .select(
            "id,type,amount,description,category,payment_method,entry_date,clients(name),orders(number)",
          )
          .gte("entry_date", from ?? today)
          .lte("entry_date", to ?? from ?? today)
          .order("created_at", { ascending: false });
        if (type) q = q.eq("type", type);
        const { data, error } = await q.limit(100);
        if (error) return { error: error.message };
        return {
          entries: (data ?? []).filter((entry) => !(entry.category ?? "").startsWith("__decode_")),
        };
      },
    }),
    cash_status: tool({
      description:
        "Panorama do caixa do dia: total de entradas, saídas, saldo, e se o dia já foi fechado.",
      inputSchema: z.object({
        date: z.string().optional().describe("YYYY-MM-DD — padrão: hoje (America/Sao_Paulo)"),
      }),
      execute: async ({ date }) => fetchCashStatus(supabase, date),
    }),
    close_cash: tool({
      description:
        "Fecha o caixa de um dia. Informe o dinheiro contado; o sistema calcula a diferença vs esperado.",
      inputSchema: z.object({
        date: z.string().optional().describe("YYYY-MM-DD — padrão: hoje"),
        initial_amount: z.number().default(0),
        counted_cash: z.number(),
        notes: z.string().optional(),
      }),
      execute: async ({ date, initial_amount, counted_cash, notes }) => {
        const day = date ?? new Date().toISOString().slice(0, 10);
        const { data: existing } = await supabase
          .from("cash_closures")
          .select("id")
          .eq("closure_date", day)
          .maybeSingle();
        if (existing) return { error: `Caixa do dia ${day} já foi fechado.` };
        const { data: entries } = await supabase
          .from("cash_entries")
          .select("type,amount,payment_method,category")
          .eq("entry_date", day);
        const rows = (entries ?? []).filter(
          (entry) => !(entry.category ?? "").startsWith("__decode_"),
        );
        const total_in = rows
          .filter((e) => e.type === "entrada")
          .reduce((s, e) => s + Number(e.amount), 0);
        const total_out = rows
          .filter((e) => e.type === "saida")
          .reduce((s, e) => s + Number(e.amount), 0);
        const by_method: Record<string, number> = {};
        for (const e of rows) {
          const k = e.payment_method ?? "outro";
          const sign = e.type === "entrada" ? 1 : -1;
          by_method[k] = (by_method[k] ?? 0) + sign * Number(e.amount);
        }
        const cashIn = rows
          .filter((e) => e.type === "entrada" && (e.payment_method ?? "dinheiro") === "dinheiro")
          .reduce((s, e) => s + Number(e.amount), 0);
        const cashOut = rows
          .filter((e) => e.type === "saida" && (e.payment_method ?? "dinheiro") === "dinheiro")
          .reduce((s, e) => s + Number(e.amount), 0);
        const expected_cash = initial_amount + cashIn - cashOut;
        const difference = counted_cash - expected_cash;
        const { data, error } = await supabase
          .from("cash_closures")
          .insert({
            closure_date: day,
            closed_at: new Date().toISOString(),
            initial_amount,
            expected_cash,
            counted_cash,
            difference,
            total_in,
            total_out,
            by_method,
            entries_count: rows.length,
            notes,
            created_by: userId,
          })
          .select("id,closure_date,expected_cash,counted_cash,difference,total_in,total_out")
          .single();
        if (error) return { error: error.message };
        return { success: true, closure: data };
      },
    }),
    create_pdv_sale: tool({
      description:
        "Registra uma venda no PDV: cria OS com os itens, marca como paga se payment=total, e lança entrada no caixa. Ideal para venda balcão.",
      inputSchema: z.object({
        clientId: z.string().uuid().optional(),
        clientName: z.string().optional(),
        items: z
          .array(
            z.object({
              description: z.string(),
              quantity: z.number().default(1),
              unit_price: z.number(),
            }),
          )
          .min(1),
        payment_method: z
          .enum(["dinheiro", "pix", "credito", "debito", "boleto", "transferencia", "outro"])
          .default("dinheiro"),
        amount_paid: z.number().optional().describe("Se omitido, considera total."),
        notes: z.string().optional(),
      }),
      execute: async ({ clientId, clientName, items, payment_method, amount_paid, notes }) => {
        const cId = await resolveClientId(supabase, clientId, clientName);
        if (!cId) return { error: "Cliente não localizado. Crie primeiro com create_client." };
        const total = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
        const paid = amount_paid ?? total;
        const { data: order, error } = await supabase
          .from("orders")
          .insert({
            client_id: cId,
            title: "Venda balcão",
            total,
            paid,
            payment_method,
            production_status: paid >= total ? "entregue" : "pronto_para_retirada",
            created_by: userId,
            attendant_id: userId,
            client_notes: notes,
          })
          .select("id,number,total,paid")
          .single();
        if (error) return { error: error.message };
        const rows = items.map((i) => ({
          order_id: order.id,
          description: i.description,
          quantity: i.quantity,
          unit_price: i.unit_price,
          subtotal: i.quantity * i.unit_price,
        }));
        const { error: itemsErr } = await supabase.from("order_items").insert(rows);
        if (itemsErr) return { error: itemsErr.message };
        if (paid > 0) {
          await supabase.from("cash_entries").insert({
            type: "entrada",
            amount: paid,
            description: `PDV #${order.number}`,
            category: "venda",
            payment_method,
            entry_date: new Date().toISOString().slice(0, 10),
            order_id: order.id,
            client_id: cId,
            created_by: userId,
          });
        }
        return {
          success: true,
          sale: { order_number: order.number, total, paid, payment_method },
        };
      },
    }),
    create_quote: tool({
      description:
        "Cria um orçamento. Informe clientId OU clientName, itens com descrição/quantidade/preço. Desconto e validade opcionais.",
      inputSchema: z.object({
        clientId: z.string().uuid().optional(),
        clientName: z.string().optional(),
        description: z.string().optional(),
        items: z
          .array(
            z.object({
              description: z.string(),
              quantity: z.number().positive().default(1),
              unit_price: z.number().nonnegative(),
            }),
          )
          .min(1),
        discount: z.number().nonnegative().optional(),
        validityDate: z.string().optional().describe("YYYY-MM-DD"),
        notes: z.string().optional(),
      }),
      execute: async (input) => {
        const clientId = await resolveClientId(supabase, input.clientId, input.clientName);
        if (!clientId)
          return {
            error: `Cliente "${input.clientName ?? ""}" não encontrado. Crie primeiro com create_client.`,
          };
        const subtotal = input.items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0);
        const discount = input.discount ?? 0;
        if (discount > subtotal) return { error: "O desconto não pode superar o subtotal." };
        const { data: quote, error } = await supabase
          .from("quotes")
          .insert({
            client_id: clientId,
            description: input.description ?? null,
            discount,
            total: subtotal - discount,
            validity_date: input.validityDate ?? null,
            notes: input.notes ?? null,
            status: "em_analise",
            created_by: userId,
          })
          .select("id,number,total,status")
          .single();
        if (error) return { error: error.message };
        const { error: itemsErr } = await supabase.from("quote_items").insert(
          input.items.map((i) => ({
            quote_id: quote.id,
            description: i.description,
            quantity: i.quantity,
            unit_price: i.unit_price,
            subtotal: i.quantity * i.unit_price,
          })),
        );
        if (itemsErr) {
          await supabase.from("quotes").delete().eq("id", quote.id);
          return { error: itemsErr.message };
        }
        return { success: true, quote };
      },
    }),
    list_quotes: tool({
      description: "Lista orçamentos recentes, opcionalmente por status.",
      inputSchema: z.object({
        status: z.enum(["em_analise", "aprovado", "recusado", "enviado"]).optional(),
        limit: z.number().int().min(1).max(30).optional(),
      }),
      execute: async ({ status, limit }) => {
        let q = supabase
          .from("quotes")
          .select("id,number,total,status,validity_date,created_at,clients(name)")
          .order("created_at", { ascending: false });
        if (status) q = q.eq("status", status);
        const { data, error } = await q.limit(limit ?? 20);
        if (error) return { error: error.message };
        return { quotes: data ?? [] };
      },
    }),
    sales_today: tool({
      description: "Vendas/entradas de caixa de hoje (America/Sao_Paulo): total e quantidade.",
      inputSchema: z.object({}),
      execute: async () => {
        const today = spToday();
        const { data, error } = await supabase
          .from("cash_entries")
          .select("amount,category,payment_method")
          .eq("entry_date", today)
          .eq("type", "entrada");
        if (error) return { error: error.message };
        const rows = (data ?? []).filter((r) => !(r.category ?? "").startsWith("__decode_"));
        return {
          date: today,
          total: rows.reduce((sum, r) => sum + Number(r.amount || 0), 0),
          count: rows.length,
        };
      },
    }),
    update_inventory_quantity: tool({
      description: "Entrada ou ajuste de estoque pelo nome do item (cria se não existir).",
      inputSchema: z.object({
        name: z.string(),
        quantity: z.number().nonnegative(),
        operation: z.enum(["entrada", "ajuste"]).default("entrada"),
      }),
      execute: async ({ name, quantity, operation }) => {
        const inventoryDb = supabase as unknown as SupabaseClient<DatabaseWithInventory>;
        const found = await inventoryDb
          .from("inventory_items")
          .select("*")
          .ilike("name", `%${escapeIlikePattern(name)}%`)
          .limit(1)
          .maybeSingle();
        if (found.error) return { error: found.error.message };
        if (!found.data) {
          const inserted = await inventoryDb
            .from("inventory_items")
            .insert({
              name,
              unit: "un",
              current_quantity: quantity,
              min_quantity: 0,
              cost_price: 0,
              notes: "Criado via Ella Admin Plus",
              active: true,
              created_by: userId,
            })
            .select("id,name,current_quantity")
            .single();
          if (inserted.error) return { error: inserted.error.message };
          return { success: true, item: inserted.data, created: true };
        }
        const previous = Number(found.data.current_quantity || 0);
        const next = operation === "entrada" ? previous + quantity : quantity;
        const updated = await inventoryDb
          .from("inventory_items")
          .update({ current_quantity: next })
          .eq("id", found.data.id);
        if (updated.error) return { error: updated.error.message };
        await inventoryDb.from("inventory_movements").insert({
          inventory_item_id: found.data.id,
          type: operation,
          quantity: Math.abs(next - previous),
          previous_quantity: previous,
          new_quantity: next,
          reason: "Ella Admin Plus",
          reference: "Ella",
          created_by: userId,
        });
        return {
          success: true,
          item: { id: found.data.id, name: found.data.name },
          previous,
          next,
        };
      },
    }),
  };
}

export const ellaChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => InputSchema.parse(v))
  .handler(async ({ data, context }) => {
    const ai = resolveNvidiaModel();
    const supabase = context.supabase;
    const userId = context.userId;

    const { data: roleRows, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (roleError) throw new Error("Não foi possível verificar suas permissões.");
    const roles = (roleRows ?? []).map((r) => r.role);
    if (!hasStaffAccess(roles)) {
      throw new Error("Acesso não liberado para esta conta.");
    }
    const isAdmin = hasAdministratorAccess(roles);

    // Escopo Decode: admin também só trata de tarefas da empresa
    // (anexo segue para o LLM, pois pode ser arte/comprovante da empresa).
    if (!data.attachments?.length && !isDecodeScopeMessage(data.message)) {
      return { response: ELLA_OUT_OF_SCOPE_RESPONSE, toolActivity: [], pendingActions: [], trace_id: "out-of-scope" };
    }

    // Comando local reconhecido (saldo, vendas de hoje, cadastro simples…)
    // é atendido direto no banco, sem depender do modelo de IA: rápido,
    // determinístico e imune a timeout/erro do provedor. Com anexo, o
    // caminho é o LLM (ele lê imagem/áudio/PDF).
    if (!data.attachments?.length && parseLocalAdminCommand(data.message)) {
      const local = await ellaLocalFallback({
        message: data.message,
        supabase,
        userId,
        isAdmin,
      });
      return { ...local, trace_id: "local-command" };
    }

    if (!ai) {
      const fallback = await ellaLocalFallback({
        message: data.message,
        supabase,
        userId,
        isAdmin,
      });
      return {
        ...fallback,
        trace_id: "local-fallback",
      };
    }

    const model = ai.model;
    const traceId = newTraceId();
    const startedAt = Date.now();

    const history = (data.conversationHistory ?? []).slice(-12).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content.slice(-2000),
    }));

    const today = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

    // Injeta conhecimento salvo (admin+both) no contexto para tornar Ella "mais inteligente".
    const { data: kb } = await supabase
      .from("ella_knowledge")
      .select("title,content,scope")
      .in("scope", ["admin", "both"])
      .order("updated_at", { ascending: false })
      .limit(40);
    const kbBlock =
      kb && kb.length
        ? `\n\nBase de conhecimento (aprendizados salvos — priorize sobre suposições):\n${kb
            .map((k) => `• [${k.scope}] ${k.title}: ${k.content}`)
            .join("\n")}`
        : "";

    // Processa anexos: áudio vira transcrição; imagem/PDF/vídeo viram partes multimodais.
    const attachments = data.attachments ?? [];
    let userText = data.message;
    const mediaParts: Array<ImagePart | FilePart> = [];
    for (const att of attachments) {
      const mt = att.mimeType.toLowerCase();
      if (mt.startsWith("audio/")) {
        const transcript = ""; // transcrição de anexo removida: IA só NVIDIA, sem gateway externo
        userText += transcript
          ? `\n\n[Áudio "${att.name}" — transcrição]: ${transcript}`
          : `\n\n[Áudio "${att.name}" enviado mas não foi possível transcrever.]`;
      } else if (mt.startsWith("image/")) {
        mediaParts.push({
          type: "image" as const,
          image: `data:${att.mimeType};base64,${att.dataBase64}`,
        });
      } else {
        mediaParts.push({
          type: "file" as const,
          data: `data:${att.mimeType};base64,${att.dataBase64}`,
          mediaType: att.mimeType,
          filename: att.name,
        });
      }
    }

    const userMessage: UserModelMessage = mediaParts.length
      ? { role: "user", content: [{ type: "text", text: userText }, ...mediaParts] }
      : { role: "user", content: userText };

    // Ella Admin Plus: escrita só para administrador e nunca direto —
    // a ferramenta prepara a ação e o administrador confirma na tela;
    // ellaAdminExecute reconfere o papel no servidor antes de executar.
    const rawTools = buildEllaTools(supabase, userId, isAdmin);
    const tools = Object.fromEntries(
      Object.entries(rawTools)
        .filter(([name]) => canUseEllaAction(roles, name))
        .map(([name, definition]) => {
          if (!isMutatingAction(name)) return [name, definition];
          return [
            name,
            {
              ...definition,
              execute: async (input: Record<string, unknown>) => ({
                status: "pending_confirmation",
                action: name,
                input,
                summary: summarizeAdminAction(name, input),
                note: "Aguardando confirmação do administrador na tela. Ainda NÃO foi salvo.",
              }),
            },
          ];
        }),
    ) as typeof rawTools;

    const runModel = (m: typeof model, useTools: boolean) =>
      generateText({
        model: m,
        system: `${ADMIN_SYSTEM_PROMPT}\n\nData/hora atual (America/Sao_Paulo): ${today}${kbBlock}`,
        messages: [...history, userMessage],
        ...(useTools ? { tools, stopWhen: stepCountIs(12) } : {}),
        maxOutputTokens: 1200,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(45_000),
      });
    try {
      let result;
      try {
        result = await runModel(model, true);
        if (!result.text?.trim() && !(result.steps ?? []).some((st) => st.toolCalls?.length)) {
          throw new Error("Modelo principal retornou resposta vazia.");
        }
      } catch (primaryError) {
        // Reserva provada sem tools: pergunta geral não pode cair no modo
        // básico só porque o caminho com ferramentas falhou.
        const fallbackModel = resolveNvidiaFallbackModel();
        if (!fallbackModel) throw primaryError;
        console.error("ellaChat primary model failed, retrying fallback sem tools:", traceId);
        result = await runModel(fallbackModel.model, false);
        if (!result.text?.trim()) throw primaryError;
      }

      const toolActivity: ToolActivity[] = [];
      for (const step of result.steps ?? []) {
        for (const tc of step.toolCalls ?? []) {
          const tr = step.toolResults?.find((r) => r.toolCallId === tc.toolCallId);
          toolActivity.push({
            name: tc.toolName,
            input: tc.input as Json,
            output: (tr?.output ?? null) as Json,
          });
        }
      }

      await logAiEvent({
        provider: "nvidia",
        model: ai.modelName,
        endpoint: "/ella",
        trace_id: traceId,
        status: "success",
        duration_ms: Date.now() - startedAt,
        user_id: userId,
        extra: { tool_calls: toolActivity.length },
      });
      const pendingActions: PendingAction[] = [];
      for (const t of toolActivity) {
        const o = t.output;
        if (isRecord(o) && o.status === "pending_confirmation" && typeof o.action === "string") {
          pendingActions.push({
            action: o.action,
            input: isRecord(o.input) ? (o.input as Record<string, Json>) : {},
            summary: typeof o.summary === "string" ? o.summary : o.action,
          });
        }
      }
      return {
        response: result.text || "Feito.",
        toolActivity,
        pendingActions,
        isAdmin,
        trace_id: traceId,
      };
    } catch (err) {
      const cls = classifyAiError(err);
      console.error("ellaChat error:", traceId, cls);
      await logAiEvent({
        provider: "nvidia",
        model: ai.modelName,
        endpoint: "/ella",
        trace_id: traceId,
        status: "error",
        duration_ms: Date.now() - startedAt,
        user_id: userId,
        ...cls,
      });
      {
        // Qualquer falha do provedor (auth, timeout, indisponível): não
        // bloqueie operações simples — degrade para as ferramentas locais.
        try {
          const fallback = await ellaLocalFallback({
            message: data.message,
            supabase,
            userId,
            isAdmin,
          });
          return {
            ...fallback,
            response: `${fallback.response}\n\nAviso: o serviço avançado de IA falhou agora; respondi pelo modo básico.`,
            trace_id: traceId,
            degraded: true,
          };
        } catch (fallbackError) {
          console.error("ellaChat local fallback failed:", traceId, fallbackError);
        }
      }

      return {
        response:
          "Tive um problema ao processar agora. Se o erro persistir, me diga o que estava tentando fazer que eu tento outro caminho.",
        toolActivity: [],
        pendingActions: [] as PendingAction[],
        isAdmin,
        error: cls.error_message,
        trace_id: traceId,
      };
    }
  });

const ExecuteInputSchema = z.object({
  action: z.string().min(1).max(60),
  input: z.record(z.string(), z.unknown()).default({}),
});

const UNDO_ALLOWED_TABLES = new Set([
  "clients",
  "services",
  "receivables",
  "cash_entries",
  "reminders",
  "ella_knowledge",
  "quotes",
  "orders",
]);

/**
 * Executa uma ação Ella Admin Plus já confirmada na tela.
 * Trava no servidor: sessão obrigatória + papel administrador em
 * public.user_roles reconferido aqui; usuário comum/equipe recebe erro.
 * A escrita roda com a sessão do administrador, então RLS também vale.
 */
export const ellaAdminExecute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => ExecuteInputSchema.parse(v))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const userId = context.userId;
    const { data: roleRows, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (roleError) throw new Error("Não foi possível verificar suas permissões.");
    const roles = (roleRows ?? []).map((r) => r.role);
    if (!hasAdministratorAccess(roles)) {
      throw new Error("Ella Admin Plus é só para administrador.");
    }
    const traceId = newTraceId();
    const startedAt = Date.now();

    if (data.action === "undo_delete") {
      const table = String(data.input.table ?? "");
      const id = String(data.input.id ?? "");
      if (!UNDO_ALLOWED_TABLES.has(table) || !/^[0-9a-f-]{36}$/i.test(id)) {
        throw new Error("Desfazer inválido.");
      }
      const { error } = await supabase
        .from(table as "clients")
        .delete()
        .eq("id", id);
      await logAiEvent({
        provider: "ella-admin-plus",
        endpoint: "/ella/execute",
        trace_id: traceId,
        status: error ? "error" : "success",
        duration_ms: Date.now() - startedAt,
        user_id: userId,
        extra: { action: "undo_delete", table },
      });
      if (error) throw new Error(`Não consegui desfazer: ${error.message}`);
      return {
        success: true,
        action: "undo_delete",
        summary: "Registro removido (desfeito).",
        result: null as Json,
        undo: null,
      };
    }

    if (!isMutatingAction(data.action) || !canUseEllaAction(roles, data.action)) {
      throw new Error("Ação não permitida.");
    }
    const rawTools = buildEllaTools(supabase, userId, true);
    const definition = rawTools[data.action as keyof typeof rawTools];
    if (!definition?.execute) throw new Error("Ação desconhecida.");
    const parsed = (definition.inputSchema as z.ZodType).parse(data.input);
    const result = (await definition.execute(
      parsed as never,
      {
        toolCallId: traceId,
        messages: [],
      } as never,
    )) as Record<string, unknown>;
    const failed = typeof result?.error === "string";
    await logAiEvent({
      provider: "ella-admin-plus",
      endpoint: "/ella/execute",
      trace_id: traceId,
      status: failed ? "error" : "success",
      duration_ms: Date.now() - startedAt,
      user_id: userId,
      extra: { action: data.action, summary: summarizeAdminAction(data.action, data.input) },
    });
    if (failed) throw new Error(String(result.error));

    let undo: { table: string; id: string; label: string } | null = null;
    const table = undoTableFor(data.action);
    const created = (result.client ??
      result.service ??
      result.receivable ??
      result.entry ??
      result.reminder ??
      result.knowledge ??
      result.quote ??
      result.order) as { id?: string } | undefined;
    if (table && created?.id) {
      undo = { table, id: created.id, label: "Desfazer (apagar o que foi criado)" };
    }
    return {
      success: true,
      action: data.action,
      summary: summarizeAdminAction(data.action, data.input),
      result: result as Json,
      undo,
    };
  });

/** Diz à tela se a conta é administradora (mostrar Ella Admin Plus e voz). */
export const ellaAdminStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roleRows } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const roles = (roleRows ?? []).map((r) => r.role);
    return { isAdmin: hasAdministratorAccess(roles), isStaff: hasStaffAccess(roles) };
  });
