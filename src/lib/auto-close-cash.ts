import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert } from "@/integrations/supabase/types";
import { addDaysIso, boxOf, isInternalEntry, spToday, type FinanceEntry } from "./finance";

const PAGE = 1000;

function methodKey(pm: string | null | undefined): "cash" | "pix" | "debit" | "credit" | "other" {
  const m = String(pm || "").toLowerCase();
  if (m.includes("dinheiro")) return "cash";
  if (m.includes("pix")) return "pix";
  if (m.includes("déb") || m.includes("deb")) return "debit";
  if (m.includes("créd") || m.includes("cred")) return "credit";
  return "other";
}

type DayBucket = {
  total_in: number;
  total_out: number;
  by_method: Record<string, number>;
  entries_count: number;
};

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/**
 * Fecha automaticamente todos os dias anteriores a hoje (America/Sao_Paulo)
 * que ainda não têm fechamento, garantindo histórico sequencial no /closures.
 *
 * Regras de segurança do dinheiro:
 * - Qualquer erro de leitura ABORTA sem gravar nada: fechar com dado parcial
 *   (ex.: lista truncada no limite de 1000 linhas) gravaria total errado
 *   como se fosse o fechamento do dia.
 * - Leituras paginadas até esgotar.
 * - Só entra o caixa Decode; lançamento pessoal não é fechamento da loja.
 * - counted_cash/difference ficam NULL: ninguém contou a gaveta, então a
 *   diferença não é apurada — nunca fabricar "bateu certinho".
 */
export async function autoCloseMissingDays(): Promise<number> {
  const todayIso = spToday();
  const yesterdayIso = addDaysIso(todayIso, -1);

  // Reference start: dia após o último fechamento OU primeira entrada.
  const { data: lastClosure, error: lastError } = await supabase
    .from("cash_closures")
    .select("closure_date")
    .order("closure_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastError) throw lastError;

  let startDate: string | null = null;
  if (lastClosure?.closure_date) {
    startDate = addDaysIso(lastClosure.closure_date, 1);
  } else {
    // Primeira entrada real do caixa Decode (ignora registros internos e
    // o caixa pessoal), paginando porque os internos podem vir primeiro.
    for (let from = 0; !startDate; from += PAGE) {
      const { data, error } = await supabase
        .from("cash_entries")
        .select("*")
        .order("entry_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw error;
      const rows = (data ?? []) as FinanceEntry[];
      startDate =
        rows.find((entry) => !isInternalEntry(entry) && boxOf(entry) === "decode")?.entry_date ||
        null;
      if (rows.length < PAGE) break;
    }
  }

  if (!startDate || startDate > yesterdayIso) return 0;

  // Limita janela para no máximo 90 dias para não gerar histórico gigante.
  const capStart = addDaysIso(yesterdayIso, -90);
  if (startDate < capStart) startDate = capStart;

  // Dias já fechados na janela (paginado: a janela pode passar de 1000
  // fechamentos se houver duplicados antigos).
  const closed = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("cash_closures")
      .select("closure_date")
      .gte("closure_date", startDate)
      .lte("closure_date", yesterdayIso)
      .order("closure_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data ?? []) closed.add(row.closure_date);
    if (!data || data.length < PAGE) break;
  }

  // Movimento por dia na janela, paginado e só do caixa Decode.
  const days = new Map<string, DayBucket>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("cash_entries")
      .select("*")
      .gte("entry_date", startDate)
      .lte("entry_date", yesterdayIso)
      .order("entry_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as FinanceEntry[];
    for (const e of rows) {
      if (isInternalEntry(e) || boxOf(e) !== "decode") continue;
      let b = days.get(e.entry_date);
      if (!b) {
        b = {
          total_in: 0,
          total_out: 0,
          by_method: { cash: 0, pix: 0, debit: 0, credit: 0, other: 0 },
          entries_count: 0,
        };
        days.set(e.entry_date, b);
      }
      const amt = Number(e.amount || 0);
      b.entries_count += 1;
      if (e.type === "saida") {
        b.total_out = round2(b.total_out + amt);
      } else {
        b.total_in = round2(b.total_in + amt);
        const k = methodKey(e.payment_method);
        b.by_method[k] = round2((b.by_method[k] || 0) + amt);
      }
    }
    if (rows.length < PAGE) break;
  }

  const rows: TablesInsert<"cash_closures">[] = [];
  for (let d = startDate; d <= yesterdayIso; d = addDaysIso(d, 1)) {
    if (closed.has(d)) continue;
    const b: DayBucket = days.get(d) ?? {
      total_in: 0,
      total_out: 0,
      by_method: { cash: 0, pix: 0, debit: 0, credit: 0, other: 0 },
      entries_count: 0,
    };
    rows.push({
      closure_date: d,
      operator: "Automático",
      initial_amount: 0,
      expected_cash: b.by_method.cash || 0,
      // Ninguém contou a gaveta: NULL, não "contado = esperado".
      counted_cash: null,
      difference: null,
      total_in: b.total_in,
      total_out: b.total_out,
      by_method: b.by_method,
      entries_count: b.entries_count,
      notes:
        b.entries_count === 0
          ? "Fechamento automático — sem movimento (gaveta não contada)"
          : "Fechamento automático de fim de dia (gaveta não contada)",
    });
  }

  if (!rows.length) return 0;

  const { error } = await supabase.from("cash_closures").insert(rows);
  if (!error) return rows.length;
  if (error.code !== "23505") throw error;

  // Corrida com outro fechamento (unique closure_date): grava um a um,
  // pulando o dia que já foi fechado, sem perder os demais.
  let inserted = 0;
  for (const row of rows) {
    const { error: rowError } = await supabase.from("cash_closures").insert(row);
    if (!rowError) inserted += 1;
    else if (rowError.code !== "23505") throw rowError;
  }
  return inserted;
}
