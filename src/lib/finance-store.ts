// Persistência do financeiro que ainda não tem tabela própria em produção
// (metas, orçamento por categoria, favoritos e contas a pagar).
//
// Caminho preferido: tabelas `finance_settings` e `payables` criadas pela
// migration 20261216170000_pdv_finance.sql. Enquanto ela não for aplicada no
// Supabase, usa registros internos em `cash_entries` (categoria __decode_*,
// RLS de admin/financeiro, filtrados de todas as telas de caixa) — dado real
// e persistente no banco, nunca localStorage nem tela que finge salvar.

import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert } from "@/integrations/supabase/types";
import { isInternalEntry, money, withBoxNotes, type CashBox } from "./finance";

export interface FinanceConfig {
  goals: { day: number | null; month: number | null };
  budgets: Record<string, number>;
  favorites: string[];
}

export const EMPTY_FINANCE_CONFIG: FinanceConfig = {
  goals: { day: null, month: null },
  budgets: {},
  favorites: [],
};

export interface Payable {
  id: string;
  description: string;
  supplier: string | null;
  category: string | null;
  amount: number;
  due_date: string | null;
  status: "pendente" | "pago" | "cancelado";
  paid_at: string | null;
  payment_method: string | null;
  cash_entry_id: string | null;
  notes: string | null;
}

export type PayableInput = Omit<Payable, "id">;

const CONFIG_CATEGORY = "__decode_finance__";
const PAYABLE_CATEGORY = "__decode_payable__";
const CONFIG_KEY = "pdv_finance_config";

// Builder mínimo para tabelas fora do types.ts (mesmo padrão de inventory.tsx).
interface QueryResult<T> {
  data: T | null;
  error: { message: string; code?: string } | null;
}
interface TableBuilder<Row> extends PromiseLike<QueryResult<Row[]>> {
  select: (columns?: string) => TableBuilder<Row>;
  insert: (values: Record<string, unknown>) => TableBuilder<Row>;
  update: (values: Record<string, unknown>) => TableBuilder<Row>;
  delete: () => TableBuilder<Row>;
  eq: (column: string, value: string) => TableBuilder<Row>;
  order: (column: string, opts?: { ascending?: boolean }) => TableBuilder<Row>;
  limit: (count: number) => TableBuilder<Row>;
  maybeSingle: () => Promise<QueryResult<Row>>;
  single: () => Promise<QueryResult<Row>>;
}
function table<Row>(name: string): TableBuilder<Row> {
  return (supabase as unknown as { from: (t: string) => TableBuilder<Row> }).from(name);
}

// Só o `true` é cacheado: um `false` pode ser migration aplicada depois
// (ou falha transitória de rede/RLS) — cachear false prendia a tela no
// fallback em cash_entries até recarregar a página.
let settingsTableAvailable = false;
let payablesTableAvailable = false;

async function hasSettingsTable(): Promise<boolean> {
  if (settingsTableAvailable) return true;
  const { error } = await table("finance_settings").select("key").limit(1);
  settingsTableAvailable = !error;
  return settingsTableAvailable;
}

async function hasPayablesTable(): Promise<boolean> {
  if (payablesTableAvailable) return true;
  const { error } = await table("payables").select("id").limit(1);
  payablesTableAvailable = !error;
  return payablesTableAvailable;
}

function parseConfig(value: unknown): FinanceConfig {
  if (!value || typeof value !== "object") return EMPTY_FINANCE_CONFIG;
  const raw = value as Partial<FinanceConfig>;
  return {
    goals: {
      day: raw.goals?.day ? money(raw.goals.day) : null,
      month: raw.goals?.month ? money(raw.goals.month) : null,
    },
    budgets: Object.fromEntries(Object.entries(raw.budgets ?? {}).filter(([, v]) => Number(v) > 0)),
    favorites: Array.isArray(raw.favorites)
      ? raw.favorites.filter((f) => typeof f === "string")
      : [],
  };
}

export async function loadFinanceConfig(): Promise<FinanceConfig> {
  if (await hasSettingsTable()) {
    const { data, error } = await table<{ value: unknown }>("finance_settings")
      .select("value")
      .eq("key", CONFIG_KEY)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return parseConfig(data?.value);
  }
  const { data, error } = await supabase
    .from("cash_entries")
    .select("id, notes")
    .eq("category", CONFIG_CATEGORY)
    .eq("description", CONFIG_KEY)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.notes) return EMPTY_FINANCE_CONFIG;
  try {
    return parseConfig(JSON.parse(data.notes));
  } catch {
    return EMPTY_FINANCE_CONFIG;
  }
}

export async function saveFinanceConfig(config: FinanceConfig): Promise<void> {
  const clean = parseConfig(config);
  if (await hasSettingsTable()) {
    const { data: existing, error: existingError } = await table<{ key: string }>(
      "finance_settings",
    )
      .select("key")
      .eq("key", CONFIG_KEY)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    // Confirma a linha gravada (.select de volta): update/insert sem linha
    // retornada = RLS/sem permissão silencioso, nunca "salvo" fingido.
    const result = existing
      ? await table<{ key: string }>("finance_settings")
          .update({ value: clean })
          .eq("key", CONFIG_KEY)
          .select("key")
      : await table<{ key: string }>("finance_settings")
          .insert({ key: CONFIG_KEY, value: clean })
          .select("key");
    if (result.error) throw new Error(result.error.message);
    if (!result.data?.length || result.data[0].key !== CONFIG_KEY) {
      throw new Error("A configuração não foi gravada no banco (nenhuma linha confirmada).");
    }
    return;
  }
  const notes = JSON.stringify(clean);
  const { data: existing, error: existingError } = await supabase
    .from("cash_entries")
    .select("id")
    .eq("category", CONFIG_CATEGORY)
    .eq("description", CONFIG_KEY)
    .limit(1)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) {
    const { data, error } = await supabase
      .from("cash_entries")
      .update({ notes })
      .eq("id", existing.id)
      .select("id");
    if (error) throw error;
    if (!data?.length) {
      throw new Error("A configuração não foi gravada no banco (nenhuma linha confirmada).");
    }
    return;
  }
  const { data, error } = await supabase
    .from("cash_entries")
    .insert({
      type: "entrada",
      description: CONFIG_KEY,
      category: CONFIG_CATEGORY,
      amount: 0,
      entry_date: "1970-01-01",
      notes,
    })
    .select("id");
  if (error) throw error;
  if (!data?.length) {
    throw new Error("A configuração não foi gravada no banco (nenhuma linha confirmada).");
  }
}

// ---------- Contas a pagar ----------

interface PayableRow extends Omit<Payable, "amount"> {
  amount: number | string;
}

const toPayable = (row: PayableRow): Payable => ({ ...row, amount: money(row.amount) });

export async function listPayables(): Promise<Payable[]> {
  if (await hasPayablesTable()) {
    const { data, error } = await table<PayableRow>("payables")
      .select("*")
      .order("due_date", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map(toPayable);
  }
  const { data, error } = await supabase
    .from("cash_entries")
    .select("id, description, amount, entry_date, notes")
    .eq("category", PAYABLE_CATEGORY)
    .order("entry_date", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => {
    let extra: Partial<Payable> = {};
    try {
      extra = row.notes ? (JSON.parse(row.notes) as Partial<Payable>) : {};
    } catch {
      extra = {};
    }
    return {
      id: row.id,
      description: row.description,
      supplier: extra.supplier ?? null,
      category: extra.category ?? null,
      amount: money(row.amount),
      due_date: row.entry_date === "1970-01-01" ? null : row.entry_date,
      status: extra.status ?? "pendente",
      paid_at: extra.paid_at ?? null,
      payment_method: extra.payment_method ?? null,
      cash_entry_id: extra.cash_entry_id ?? null,
      notes: extra.notes ?? null,
    };
  });
}

function payableNotes(input: PayableInput): string {
  const { description: _d, amount: _a, due_date: _due, ...rest } = input;
  return JSON.stringify(rest);
}

export async function createPayable(input: PayableInput): Promise<Payable> {
  if (await hasPayablesTable()) {
    const { data, error } = await table<PayableRow>("payables")
      .insert({ ...input })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Falha ao criar conta a pagar");
    return toPayable(data);
  }
  const { data, error } = await supabase
    .from("cash_entries")
    .insert({
      type: "saida",
      description: input.description,
      category: PAYABLE_CATEGORY,
      amount: input.amount,
      entry_date: input.due_date ?? "1970-01-01",
      notes: payableNotes(input),
    })
    .select("id")
    .single();
  if (error) throw error;
  return { ...input, id: data.id };
}

export async function updatePayable(id: string, patch: Partial<PayableInput>): Promise<void> {
  if (await hasPayablesTable()) {
    const { error } = await table("payables")
      .update({ ...patch })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  const current = (await listPayables()).find((p) => p.id === id);
  if (!current) throw new Error("Conta a pagar não encontrada");
  const next: PayableInput = { ...current, ...patch };
  const { error } = await supabase
    .from("cash_entries")
    .update({
      description: next.description,
      amount: next.amount,
      entry_date: next.due_date ?? "1970-01-01",
      notes: payableNotes(next),
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deletePayable(id: string): Promise<void> {
  if (await hasPayablesTable()) {
    const { error } = await table("payables").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await supabase.from("cash_entries").delete().eq("id", id);
  if (error) throw error;
}

// ---------- Lançamento de caixa com caixa Decode/Pessoal ----------

export type CashEntryInsert = TablesInsert<"cash_entries"> & { box?: CashBox };

/**
 * Insere lançamento gravando a caixa: coluna `box` quando a migration já foi
 * aplicada; marcador nas observações enquanto não foi (leitura aceita os dois).
 */
export async function insertCashEntry(payload: CashEntryInsert): Promise<{ id: string }> {
  const box: CashBox = payload.box ?? "decode";
  const { box: _box, ...base } = payload;
  const withMarker: TablesInsert<"cash_entries"> = {
    ...base,
    notes: withBoxNotes(base.notes, box) || null,
  };
  const attempt = await table<{ id: string }>("cash_entries")
    .insert({ ...withMarker, box })
    .select("id")
    .single();
  if (!attempt.error && attempt.data) return { id: attempt.data.id };
  // Retry sem a coluna `box` SÓ quando ela ainda não existe no banco.
  // Qualquer outro erro (rede, RLS, constraint) não repete o insert:
  // repetir poderia duplicar o lançamento se o primeiro gravou.
  const message = attempt.error?.message ?? "";
  const boxColumnMissing =
    message.includes("box") &&
    (attempt.error?.code === "PGRST204" ||
      attempt.error?.code === "42703" ||
      /column|schema cache/i.test(message));
  if (!boxColumnMissing) {
    // Id fornecido pelo chamador + conflito de PK = lançamento já gravado
    // numa tentativa anterior cuja resposta se perdeu: é o mesmo registro.
    if (attempt.error?.code === "23505" && base.id) return { id: base.id };
    throw new Error(message || "Não consegui salvar o lançamento.");
  }
  const { data, error } = await supabase
    .from("cash_entries")
    .insert(withMarker)
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505" && base.id) return { id: base.id };
    throw error;
  }
  return { id: data.id };
}

export { isInternalEntry };
