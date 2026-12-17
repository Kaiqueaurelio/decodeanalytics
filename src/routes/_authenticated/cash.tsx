import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Camera,
  Download,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { FinanceAreaTabs } from "@/components/finance/AreaTabs";
import { FinanceCalendar } from "@/components/FinanceCalendar";
import { NumericKeypad } from "@/components/finance/NumericKeypad";
import { useCompanyInfo } from "@/hooks/useCompanyInfo";
import { readReceiptPhoto } from "@/lib/api/receipt-ocr.functions";
import {
  budgetUsage,
  cashEntriesCsv,
  categoryTotals,
  dueBucket,
  entryTotals,
  filterByBox,
  findPossibleDuplicate,
  groupCashFlow,
  money,
  monthKeyOf,
  monthSummary,
  parseReceiptText,
  profitByProduct,
  project30Days,
  shiftMonth,
  spToday,
  visibleEntries,
  type CashBox,
  type Granularity,
} from "@/lib/finance";
import {
  createPayable,
  deletePayable,
  insertCashEntry,
  listPayables,
  loadFinanceConfig,
  saveFinanceConfig,
  updatePayable,
  type Payable,
} from "@/lib/finance-store";
import {
  brl,
  fmtDate,
  parseMoneyBR,
  CASH_IN_CATEGORIES,
  CASH_OUT_CATEGORIES,
  PAYMENT_METHODS,
} from "@/lib/format";
import { generateCashReportPDF } from "@/lib/pdf";
import { cn, errorMessage } from "@/lib/utils";
import { useActionGuard } from "@/lib/use-action-guard";
import { confirmAction } from "@/components/confirm-dialog";

export const Route = createFileRoute("/_authenticated/cash")({ component: CashPage });

type BoxFilter = CashBox | "geral";

const DUE_LABEL: Record<string, string> = {
  vencida: "Vencida",
  hoje: "Vence hoje",
  amanha: "Vence amanhã",
  futura: "Futura",
  sem_data: "Sem vencimento",
  paga: "Paga",
};

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-3">
      <h3 className="text-base font-black text-foreground">{title}</h3>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function CashPage() {
  const qc = useQueryClient();
  const companyInfo = useCompanyInfo();
  const { run: runGuarded, isBusy } = useActionGuard();
  // Ids de lançamento reusados num retry após falha ambígua (não duplica).
  const pendingEntryRef = useRef<{ signature: string; id: string } | null>(null);
  const pendingPayableEntryRef = useRef<Map<string, string>>(new Map());
  const today = spToday();
  const [box, setBox] = useState<BoxFilter>("geral");
  const [month, setMonth] = useState(monthKeyOf(today));
  const [granularity, setGranularity] = useState<Granularity>("dia");
  const [entryOpen, setEntryOpen] = useState(false);
  const [payableOpen, setPayableOpen] = useState(false);
  const [editingPayable, setEditingPayable] = useState<Payable | null>(null);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrText, setOcrText] = useState("");
  const [budgetDraft, setBudgetDraft] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    type: "entrada" as "entrada" | "saida",
    description: "",
    category: "",
    amount: "",
    entry_date: today,
    payment_method: "Pix",
    box: "decode" as CashBox,
    notes: "",
  });
  const [payableForm, setPayableForm] = useState({
    description: "",
    supplier: "",
    category: "",
    amount: "",
    due_date: today,
    notes: "",
  });

  const {
    data: entries = [],
    isLoading: entriesLoading,
    error: entriesError,
    refetch: refetchEntries,
  } = useQuery({
    queryKey: ["cash_entries_all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_entries")
        .select("*, clients(name)")
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: receivables = [] } = useQuery({
    queryKey: ["cash_receivables"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("receivables")
        .select("*, clients(name, whatsapp), orders(production_status)")
        .order("due_date", { ascending: true })
        .limit(1000);
      if (error) throw error;
      return (data ?? []).filter(
        (row) =>
          money(row.amount) > 0 &&
          row.status !== "cancelado" &&
          row.orders?.production_status !== "cancelado",
      );
    },
  });

  const { data: payables = [] } = useQuery({
    queryKey: ["payables"],
    queryFn: listPayables,
  });

  const {
    data: financeConfig,
    isLoading: financeConfigLoading,
    error: financeConfigError,
  } = useQuery({
    queryKey: ["finance_config"],
    queryFn: loadFinanceConfig,
  });

  const { data: soldItems = [] } = useQuery({
    queryKey: ["cash_sold_items", month],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("order_items")
        .select(
          "description, quantity, unit_price, subtotal, service_id, created_at, orders(production_status, performed_on)",
        )
        .gte("created_at", `${month}-01T00:00:00-03:00`)
        .lt("created_at", `${shiftMonth(month, 1)}-01T00:00:00-03:00`)
        .limit(2000);
      if (error) throw error;
      return (data ?? []).filter((item) => item.orders?.production_status !== "cancelado");
    },
  });

  const { data: inventory = [] } = useQuery({
    queryKey: ["cash_inventory"],
    queryFn: async () => {
      const builder = supabase as unknown as {
        from: (table: string) => {
          select: (columns: string) => PromiseLike<{
            data: { service_id: string | null; cost_price: number }[] | null;
            error: { message: string } | null;
          }>;
        };
      };
      const { data, error } = await builder
        .from("inventory_items")
        .select("service_id, cost_price");
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: closures = [] } = useQuery({
    queryKey: ["cash_closures_recent"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_closures")
        .select("*")
        .order("closure_date", { ascending: false })
        .limit(7);
      if (error) throw error;
      return data ?? [];
    },
  });

  const boxEntries = useMemo(() => filterByBox(entries, box), [entries, box]);
  const decodeBalance = useMemo(
    () => entryTotals(filterByBox(entries, "decode")).balance,
    [entries],
  );
  const personalBalance = useMemo(
    () => entryTotals(filterByBox(entries, "pessoal")).balance,
    [entries],
  );
  const monthFrom = `${month}-01`;
  const monthTo = `${shiftMonth(month, 1)}-01`;
  const flow = useMemo(
    () =>
      groupCashFlow(boxEntries, granularity, {
        from: monthFrom,
        to: `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()}`,
      }),
    [boxEntries, granularity, month, monthFrom],
  );
  const monthEntries = useMemo(
    () => boxEntries.filter((entry) => monthKeyOf(entry.entry_date) === month),
    [boxEntries, month],
  );
  const summary = useMemo(() => monthSummary(boxEntries, month), [boxEntries, month]);
  const categoriesIn = useMemo(() => categoryTotals(monthEntries, "entrada"), [monthEntries]);
  const categoriesOut = useMemo(() => categoryTotals(monthEntries, "saida"), [monthEntries]);
  const budgets = useMemo(
    () => budgetUsage(boxEntries, month, financeConfig?.budgets ?? {}),
    [boxEntries, month, financeConfig],
  );
  const currentBalance = entryTotals(boxEntries).balance;
  const projection = useMemo(
    () =>
      project30Days(
        currentBalance,
        box === "pessoal" ? [] : receivables,
        box === "pessoal" ? [] : payables,
        today,
      ),
    [currentBalance, receivables, payables, today, box],
  );
  const profitRows = useMemo(() => {
    const costMap = new Map<string, number>();
    for (const item of inventory) {
      if (item.service_id && Number(item.cost_price) > 0) {
        costMap.set(item.service_id, Number(item.cost_price));
      }
    }
    return profitByProduct(soldItems, costMap).slice(0, 15);
  }, [soldItems, inventory]);

  function invalidateFinance() {
    qc.invalidateQueries({ queryKey: ["cash_entries_all"] });
    qc.invalidateQueries({ queryKey: ["cash"] });
    qc.invalidateQueries({ queryKey: ["cash_receivables"] });
    qc.invalidateQueries({ queryKey: ["receivables"] });
    qc.invalidateQueries({ queryKey: ["payables"] });
    qc.invalidateQueries({ queryKey: ["finance_config"] });
    qc.invalidateQueries({ queryKey: ["pdv_cash_entries_today"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  }

  async function saveEntry() {
    await runGuarded("save-entry", saveEntryInner);
  }

  async function saveEntryInner() {
    const amount = parseMoneyBR(form.amount) ?? 0;
    if (!form.description.trim() || amount <= 0) {
      return toast.error("Preencha descrição e um valor maior que zero.");
    }
    // Duplicidade checa TODOS os caixas (Decode + Pessoal), não só o
    // filtro da tela; aviso sem bloquear o lançamento manual.
    const duplicate = findPossibleDuplicate(entries, {
      amount,
      entry_date: form.entry_date,
      description: form.description,
      payment_method: form.payment_method,
    });
    if (duplicate) {
      toast.warning(
        `Possível duplicidade: já existe "${duplicate.description}" de ${brl(duplicate.amount)} em ${fmtDate(duplicate.entry_date)}. O lançamento será salvo mesmo assim — confira depois.`,
      );
    }
    const signature = JSON.stringify({ ...form, amount });
    if (pendingEntryRef.current?.signature !== signature) {
      pendingEntryRef.current = { signature, id: crypto.randomUUID() };
    }
    try {
      await insertCashEntry({
        id: pendingEntryRef.current.id,
        type: form.type,
        description: form.description.trim(),
        category: form.category || null,
        amount,
        entry_date: form.entry_date,
        payment_method: form.payment_method || null,
        notes: form.notes.trim() || null,
        box: form.box,
      });
      pendingEntryRef.current = null;
      toast.success("Lançamento salvo.");
      setEntryOpen(false);
      setOcrText("");
      setForm({
        type: "entrada",
        description: "",
        category: "",
        amount: "",
        entry_date: today,
        payment_method: "Pix",
        box: "decode",
        notes: "",
      });
      invalidateFinance();
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui salvar o lançamento.");
    }
  }

  async function removeEntry(id: string, description: string) {
    if (!(await confirmAction(`Excluir o lançamento "${description}"?`))) return;
    const { data: deleted, error } = await supabase
      .from("cash_entries")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) return toast.error(error.message);
    if (!deleted?.length)
      return toast.error("Nada foi excluído: lançamento não encontrado ou sem permissão.");
    toast.success("Lançamento excluído.");
    invalidateFinance();
  }

  async function handleReceiptPhoto(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Envie uma foto do comprovante.");
    if (file.size > 8 * 1024 * 1024) return toast.error("Foto maior que 8 MB.");
    setOcrBusy(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("Não consegui ler a foto."));
        reader.readAsDataURL(file);
      });
      const { text } = await readReceiptPhoto({
        data: { mimeType: file.type, dataBase64 },
      });
      const parsed = parseReceiptText(text);
      setOcrText(text);
      setForm((current) => ({
        ...current,
        description: parsed.description ?? current.description,
        category: parsed.category ?? current.category,
        amount: parsed.amount ? parsed.amount.toFixed(2) : current.amount,
        entry_date: parsed.date ?? current.entry_date,
        payment_method: parsed.paymentMethod ?? current.payment_method,
        notes: [current.notes, parsed.time ? `Hora do comprovante: ${parsed.time}` : ""]
          .filter(Boolean)
          .join(" | "),
      }));
      toast.success("Comprovante lido. Confira os dados antes de salvar.");
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui ler o comprovante.");
    } finally {
      setOcrBusy(false);
    }
  }

  async function savePayable() {
    await runGuarded("save-payable", savePayableInner);
  }

  async function savePayableInner() {
    const amount = parseMoneyBR(payableForm.amount) ?? 0;
    if (!payableForm.description.trim() || amount <= 0) {
      return toast.error("Preencha descrição e valor da conta a pagar.");
    }
    const payload = {
      description: payableForm.description.trim(),
      supplier: payableForm.supplier.trim() || null,
      category: payableForm.category || null,
      amount,
      due_date: payableForm.due_date || null,
      status: editingPayable?.status ?? ("pendente" as const),
      paid_at: editingPayable?.paid_at ?? null,
      payment_method: editingPayable?.payment_method ?? null,
      cash_entry_id: editingPayable?.cash_entry_id ?? null,
      notes: payableForm.notes.trim() || null,
    };
    try {
      if (editingPayable) await updatePayable(editingPayable.id, payload);
      else await createPayable(payload);
      toast.success(editingPayable ? "Conta a pagar atualizada." : "Conta a pagar criada.");
      setPayableOpen(false);
      setEditingPayable(null);
      invalidateFinance();
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui salvar a conta a pagar.");
    }
  }

  async function settlePayable(payable: Payable) {
    await runGuarded(`settle-payable:${payable.id}`, () => settlePayableInner(payable));
  }

  async function settlePayableInner(payable: Payable) {
    if (payable.status !== "pendente") {
      return toast.error("Esta conta não está pendente e não pode ser paga.");
    }
    if (
      !(await confirmAction(
        `Confirmar pagamento de ${brl(payable.amount)} (${payable.description})?`,
      ))
    )
      return;
    if (!pendingPayableEntryRef.current.has(payable.id)) {
      pendingPayableEntryRef.current.set(payable.id, crypto.randomUUID());
    }
    try {
      const entry = await insertCashEntry({
        id: pendingPayableEntryRef.current.get(payable.id),
        type: "saida",
        description: payable.description,
        category: payable.category || "Contas a pagar",
        amount: payable.amount,
        entry_date: today,
        payment_method: "Pix",
        notes: payable.supplier ? `Fornecedor: ${payable.supplier}` : null,
        box: "decode",
      });
      await updatePayable(payable.id, {
        status: "pago",
        paid_at: new Date().toISOString(),
        payment_method: "Pix",
        cash_entry_id: entry.id,
      });
      pendingPayableEntryRef.current.delete(payable.id);
      toast.success("Conta paga e lançada no caixa.");
      invalidateFinance();
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui baixar a conta.");
    }
  }

  async function undoPayable(payable: Payable) {
    await runGuarded(`undo-payable:${payable.id}`, () => undoPayableInner(payable));
  }

  async function undoPayableInner(payable: Payable) {
    if (
      !(await confirmAction(
        `Desfazer a baixa de "${payable.description}"? O lançamento sai do caixa.`,
      ))
    )
      return;
    try {
      if (payable.cash_entry_id) {
        const { error } = await supabase
          .from("cash_entries")
          .delete()
          .eq("id", payable.cash_entry_id);
        if (error) throw error;
      }
      await updatePayable(payable.id, {
        status: "pendente",
        paid_at: null,
        payment_method: null,
        cash_entry_id: null,
      });
      toast.success("Baixa desfeita.");
      invalidateFinance();
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui desfazer a baixa.");
    }
  }

  async function settleReceivable(receivable: (typeof receivables)[number]) {
    await runGuarded(`settle-receivable:${receivable.id}`, () => settleReceivableInner(receivable));
  }

  async function settleReceivableInner(receivable: (typeof receivables)[number]) {
    if (receivable.status === "cancelado" || receivable.orders?.production_status === "cancelado") {
      return toast.error("Cobrança cancelada não pode ser baixada.");
    }
    if (receivable.status === "pago") {
      return toast.error("Esta cobrança já foi baixada.");
    }
    if (
      !(await confirmAction(
        `Confirmar recebimento de ${brl(receivable.amount)} e lançar no caixa?`,
      ))
    )
      return;
    const rpc = supabase.rpc.bind(supabase) as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: { already_paid?: boolean } | null; error: { message: string } | null }>;
    const { data, error } = await rpc("settle_receivable_and_cash", {
      p_receivable_id: receivable.id,
      p_payment_method: receivable.payment_method || "Pix",
    });
    if (error) return toast.error(error.message);
    toast.success(
      data?.already_paid ? "Esta cobrança já estava baixada." : "Recebimento baixado no caixa.",
    );
    invalidateFinance();
  }

  async function undoReceivable(receivable: (typeof receivables)[number]) {
    await runGuarded(`undo-receivable:${receivable.id}`, () => undoReceivableInner(receivable));
  }

  async function undoReceivableInner(receivable: (typeof receivables)[number]) {
    if (receivable.status === "cancelado" || receivable.orders?.production_status === "cancelado") {
      return toast.error("A OS desta cobrança está cancelada; a baixa não pode ser desfeita.");
    }
    if (
      !(await confirmAction(
        "Desfazer esta baixa? O lançamento sai do caixa e a conta volta a pendente.",
      ))
    ) {
      return;
    }
    // RPC atômica: apaga o lançamento, reabre a conta e ajusta o pago da OS
    // numa transação só. O caminho antigo fazia 3 escritas separadas — se a
    // última falhasse, o caixa ficava sem o lançamento e a conta paga.
    const rpc = supabase.rpc.bind(supabase) as unknown as (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{
      data: { undone?: boolean; already_open?: boolean } | null;
      error: { message: string } | null;
    }>;
    const { data, error } = await rpc("undo_receivable_and_cash", {
      p_receivable_id: receivable.id,
    });
    if (error) return toast.error(error.message);
    toast.success(data?.already_open ? "Esta cobrança já estava em aberto." : "Baixa desfeita.");
    invalidateFinance();
  }

  async function saveBudget(category: string) {
    await runGuarded(`save-budget:${category}`, () => saveBudgetInner(category));
  }

  async function saveBudgetInner(category: string) {
    const rawBudget = (budgetDraft[category] ?? "").trim();
    const parsedBudget = rawBudget ? parseMoneyBR(rawBudget) : 0;
    if (parsedBudget == null || parsedBudget < 0) {
      return toast.error("Informe um teto válido (ex.: 1.234,56) ou deixe vazio para remover.");
    }
    const value = money(parsedBudget);
    if (!financeConfig) {
      return toast.error(
        financeConfigLoading
          ? "Aguarde as configurações carregarem antes de salvar o teto."
          : financeConfigError
            ? "Falha ao carregar as configurações — teto não salvo para não apagar metas/favoritos."
            : "Configurações não carregadas — teto não salvo para não apagar metas/favoritos.",
      );
    }
    const current = financeConfig;
    const budgets = { ...current.budgets };
    if (value > 0) budgets[category] = value;
    else delete budgets[category];
    try {
      await saveFinanceConfig({ ...current, budgets });
      toast.success(value > 0 ? `Teto de ${category} salvo.` : `Teto de ${category} removido.`);
      invalidateFinance();
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui salvar o teto.");
    }
  }

  function exportCsv() {
    const csv = cashEntriesCsv(monthEntries);
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `caixa-decode-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function exportPdf() {
    try {
      await generateCashReportPDF({
        company: {
          name: companyInfo.name,
          whatsapp: companyInfo.whatsappDigits,
          address: companyInfo.address,
          logo_url: "/brand/decode-logo.png",
        },
        monthLabel: month,
        boxLabel: box === "geral" ? "Geral" : box === "decode" ? "Decode" : "Pessoal",
        initialBalance: flow.initialBalance,
        totalIn: flow.totals.in,
        totalOut: flow.totals.out,
        finalBalance: flow.initialBalance + flow.totals.in - flow.totals.out,
        categoriesIn,
        categoriesOut,
        entries: monthEntries.map((entry) => ({
          entry_date: entry.entry_date,
          description: entry.description,
          category: entry.category,
          type: entry.type,
          payment_method: entry.payment_method,
          amount: money(entry.amount),
        })),
      });
      toast.success("Relatório PDF gerado.");
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui gerar o PDF.");
    }
  }

  const cats = form.type === "entrada" ? CASH_IN_CATEGORIES : CASH_OUT_CATEGORIES;
  const openReceivables = receivables.filter(
    (row) => row.status !== "pago" && row.status !== "cancelado",
  );
  const openPayables = payables.filter((row) => row.status === "pendente");

  return (
    <div className="space-y-4">
      <FinanceAreaTabs />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-foreground">Caixa e fluxo financeiro</h2>
          <p className="text-xs text-muted-foreground">
            {monthLabel(month)} · valores em reais, datas em America/Sao_Paulo
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-xl border border-border bg-card">
            {(
              [
                { value: "geral", label: "Geral" },
                { value: "decode", label: "Decode" },
                { value: "pessoal", label: "Pessoal" },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setBox(option.value)}
                className={cn(
                  "px-3 py-2 text-xs font-black",
                  box === option.value
                    ? "bg-[#080c16] text-white dark:bg-white dark:text-[#080c16]"
                    : "text-muted-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Input
            type="month"
            value={month}
            onChange={(event) => event.target.value && setMonth(event.target.value)}
            className="min-h-11 w-full min-w-0 bg-card text-foreground sm:w-44"
            aria-label="Mês do fluxo"
          />
          <Button variant="outline" onClick={exportCsv}>
            <Download className="mr-1.5 h-4 w-4" /> CSV
          </Button>
          <Button variant="outline" onClick={exportPdf}>
            <FileText className="mr-1.5 h-4 w-4" /> PDF A4
          </Button>
          <Button
            className="bg-[#080c16] font-black text-white hover:bg-[#1a202c] dark:bg-white dark:text-[#080c16] dark:hover:bg-slate-200"
            onClick={() => setEntryOpen(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" /> Novo lançamento
          </Button>
        </div>
      </div>

      {!!entriesError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm font-bold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
        >
          <span>
            Não consegui carregar os lançamentos do caixa. Os valores abaixo podem estar incompletos
            — não é saldo zerado.
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0 rounded-xl font-black"
            onClick={() => void refetchEntries()}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="bg-[#080c16] p-4 text-white">
          <p className="text-[10px] font-black uppercase tracking-widest text-white/50">
            Saldo inicial do mês
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl">
            {brl(flow.initialBalance)}
          </p>
          <p className="mt-1 text-[11px] text-white/60">
            Decode {brl(decodeBalance)} · Pessoal {brl(personalBalance)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Entradas
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl text-emerald-700 dark:text-emerald-400">
            {brl(flow.totals.in)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Saídas
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl text-rose-700 dark:text-rose-400">
            {brl(flow.totals.out)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Saldo final do mês
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl text-foreground">
            {brl(flow.initialBalance + flow.totals.in - flow.totals.out)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Saldo atual: {brl(currentBalance)}
          </p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <SectionTitle
            title="Fluxo de caixa"
            hint="Entradas, saídas, resultado e saldo acumulado"
          />
          <div className="flex overflow-hidden rounded-xl border border-border">
            {(
              [
                { value: "dia", label: "Dia" },
                { value: "semana", label: "Semana" },
                { value: "mes", label: "Mês" },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setGranularity(option.value)}
                className={cn(
                  "px-3 py-1.5 text-xs font-black",
                  granularity === option.value
                    ? "bg-[#080c16] text-white dark:bg-white dark:text-[#080c16]"
                    : "text-muted-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        {entriesLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Carregando lançamentos…</p>
        ) : flow.rows.length ? (
          <>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={flow.rows}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(value: number) => brl(value)}
                    width={90}
                  />
                  <Tooltip formatter={(value) => brl(Number(value))} />
                  <Area
                    type="monotone"
                    dataKey="balance"
                    name="Saldo acumulado"
                    stroke="#080c16"
                    fill="#080c16"
                    fillOpacity={0.12}
                  />
                  <Area
                    type="monotone"
                    dataKey="in"
                    name="Entradas"
                    stroke="#059669"
                    fill="#059669"
                    fillOpacity={0.15}
                  />
                  <Area
                    type="monotone"
                    dataKey="out"
                    name="Saídas"
                    stroke="#e11d48"
                    fill="#e11d48"
                    fillOpacity={0.12}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="py-2">Período</th>
                    <th className="py-2 text-right">Entradas</th>
                    <th className="py-2 text-right">Saídas</th>
                    <th className="py-2 text-right">Resultado</th>
                    <th className="py-2 text-right">Saldo acumulado</th>
                  </tr>
                </thead>
                <tbody>
                  {flow.rows.map((row) => (
                    <tr key={row.key} className="border-t border-border">
                      <td className="py-2 font-bold">{row.label}</td>
                      <td className="py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                        {brl(row.in)}
                      </td>
                      <td className="py-2 text-right tabular-nums text-rose-700 dark:text-rose-400">
                        {brl(row.out)}
                      </td>
                      <td className="py-2 text-right font-bold tabular-nums">{brl(row.result)}</td>
                      <td className="py-2 text-right font-black tabular-nums">
                        {brl(row.balance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Sem lançamentos neste mês/caixa ainda.
          </p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle title="Resumo do mês" />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Sobra do mês</dt>
              <dd className="text-lg font-black">{brl(summary.sobra)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Melhor dia de entrada</dt>
              <dd className="font-bold">
                {summary.bestDay
                  ? `${fmtDate(summary.bestDay.date)} · ${brl(summary.bestDay.total)}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Maior gasto</dt>
              <dd className="font-bold">
                {summary.biggestExpense
                  ? `${summary.biggestExpense.description} · ${brl(summary.biggestExpense.amount)}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Comparação com mês anterior</dt>
              <dd className="font-bold">
                Entradas{" "}
                {summary.inChangePct == null
                  ? "—"
                  : `${summary.inChangePct > 0 ? "+" : ""}${summary.inChangePct}%`}
                {" · "}Saídas{" "}
                {summary.outChangePct == null
                  ? "—"
                  : `${summary.outChangePct > 0 ? "+" : ""}${summary.outChangePct}%`}
              </dd>
            </div>
          </dl>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Entradas por categoria
              </p>
              {categoriesIn.length ? (
                categoriesIn.map((row) => (
                  <div key={row.category} className="flex justify-between py-1 text-sm">
                    <span>{row.category}</span>
                    <strong className="tabular-nums">{brl(row.total)}</strong>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">Sem entradas no mês.</p>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-400">
                Saídas por categoria
              </p>
              {categoriesOut.length ? (
                categoriesOut.map((row) => (
                  <div key={row.category} className="flex justify-between py-1 text-sm">
                    <span>{row.category}</span>
                    <strong className="tabular-nums">{brl(row.total)}</strong>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">Sem saídas no mês.</p>
              )}
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle
            title="Projeção dos próximos 30 dias"
            hint="A partir das contas a receber e a pagar em aberto"
          />
          {projection.firstNegativeDate ? (
            <div className="mb-3 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Saldo projetado fica negativo em {fmtDate(projection.firstNegativeDate)} (mínimo de{" "}
              {brl(projection.minBalance)}).
            </div>
          ) : (
            <p className="mb-3 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">
              Sem saldo negativo projetado nos próximos 30 dias.
            </p>
          )}
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={projection.rows}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(value: string) => value.slice(8, 10) + "/" + value.slice(5, 7)}
                  interval={4}
                />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(value: number) => brl(value)}
                  width={90}
                />
                <Tooltip
                  formatter={(value) => brl(Number(value))}
                  labelFormatter={(value) => fmtDate(String(value))}
                />
                <Line
                  type="monotone"
                  dataKey="balance"
                  name="Saldo projetado"
                  stroke="#080c16"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            A receber em aberto:{" "}
            {brl(openReceivables.reduce((acc, row) => acc + money(row.amount), 0))}
            {" · "}A pagar em aberto: {brl(openPayables.reduce((acc, row) => acc + row.amount, 0))}
          </p>
        </Card>
      </div>

      <FinanceCalendar
        items={[
          ...payables.map((row) => ({
            id: row.id,
            kind: "pagar" as const,
            title: row.description,
            amount: row.amount,
            dueDate: row.due_date,
            status: row.status,
            busy: isBusy(`settle-payable:${row.id}`),
            onSettle: () => void settlePayable(row),
          })),
          ...receivables.map((row) => ({
            id: row.id,
            kind: "receber" as const,
            title: row.clients?.name ?? "Cliente",
            amount: money(row.amount),
            dueDate: row.due_date,
            status: row.status,
            busy: isBusy(`settle-receivable:${row.id}`),
            onSettle: () => void settleReceivable(row),
          })),
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <SectionTitle title="Contas a receber" hint="Fiado e cobranças em aberto" />
            <Link to="/receivables" className="text-xs font-black text-foreground underline">
              Ver todas
            </Link>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {receivables.length ? (
              receivables.slice(0, 30).map((row) => {
                const bucket = dueBucket(row.due_date, today, row.status);
                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">
                        {row.clients?.name ?? "Cliente"} · {brl(row.amount)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {row.due_date ? `Vencimento ${fmtDate(row.due_date)}` : "Sem vencimento"}
                        {row.payment_method ? ` · ${row.payment_method}` : ""}
                      </p>
                      <Badge
                        variant="outline"
                        className={cn(
                          "mt-1 text-[10px]",
                          bucket === "vencida" && "border-rose-200 bg-rose-50 text-rose-700",
                          bucket === "hoje" &&
                            "border-amber-200 bg-amber-50 text-amber-800 dark:text-amber-300",
                          bucket === "amanha" &&
                            "border-amber-200 bg-amber-50 text-amber-800 dark:text-amber-300",
                          bucket === "paga" && "border-emerald-200 bg-emerald-50 text-emerald-700",
                        )}
                      >
                        {DUE_LABEL[bucket]}
                      </Badge>
                    </div>
                    {row.status === "pago" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isBusy(`undo-receivable:${row.id}`)}
                        onClick={() => undoReceivable(row)}
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" /> Desfazer
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="bg-[#080c16] font-bold text-white dark:bg-white dark:text-[#080c16]"
                        disabled={isBusy(`settle-receivable:${row.id}`)}
                        onClick={() => settleReceivable(row)}
                      >
                        Baixar
                      </Button>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Nenhuma conta a receber.
              </p>
            )}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start justify-between gap-2">
            <SectionTitle title="Contas a pagar" hint="Baixa vira saída no caixa, com desfazer" />
            <Button
              size="sm"
              className="bg-[#080c16] font-bold text-white dark:bg-white dark:text-[#080c16]"
              onClick={() => {
                setEditingPayable(null);
                setPayableForm({
                  description: "",
                  supplier: "",
                  category: "",
                  amount: "",
                  due_date: today,
                  notes: "",
                });
                setPayableOpen(true);
              }}
            >
              <Plus className="mr-1 h-4 w-4" /> Nova conta
            </Button>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {payables.length ? (
              payables.map((row) => {
                const bucket = dueBucket(row.due_date, today, row.status);
                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">
                        {row.description} · {brl(row.amount)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {row.supplier ? `${row.supplier} · ` : ""}
                        {row.due_date ? `Vencimento ${fmtDate(row.due_date)}` : "Sem vencimento"}
                      </p>
                      <Badge
                        variant="outline"
                        className={cn(
                          "mt-1 text-[10px]",
                          bucket === "vencida" && "border-rose-200 bg-rose-50 text-rose-700",
                          (bucket === "hoje" || bucket === "amanha") &&
                            "border-amber-200 bg-amber-50 text-amber-800 dark:text-amber-300",
                          bucket === "paga" && "border-emerald-200 bg-emerald-50 text-emerald-700",
                        )}
                      >
                        {DUE_LABEL[bucket]}
                      </Badge>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Editar conta a pagar"
                        onClick={() => {
                          setEditingPayable(row);
                          setPayableForm({
                            description: row.description,
                            supplier: row.supplier ?? "",
                            category: row.category ?? "",
                            amount: String(row.amount),
                            due_date: row.due_date ?? today,
                            notes: row.notes ?? "",
                          });
                          setPayableOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      {row.status === "pago" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy(`undo-payable:${row.id}`)}
                          onClick={() => undoPayable(row)}
                        >
                          <RotateCcw className="mr-1 h-3.5 w-3.5" /> Desfazer
                        </Button>
                      ) : row.status === "cancelado" ? (
                        <Badge variant="outline" className="text-[10px]">
                          Cancelada
                        </Badge>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            className="bg-[#080c16] font-bold text-white dark:bg-white dark:text-[#080c16]"
                            disabled={isBusy(`settle-payable:${row.id}`)}
                            onClick={() => settlePayable(row)}
                          >
                            Pagar
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Excluir conta a pagar"
                            onClick={async () => {
                              if (!(await confirmAction(`Excluir a conta "${row.description}"?`)))
                                return;
                              try {
                                await deletePayable(row.id);
                                invalidateFinance();
                              } catch (err) {
                                toast.error(errorMessage(err) || "Não consegui excluir.");
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4 text-rose-700 dark:text-rose-400" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Nenhuma conta a pagar cadastrada.
              </p>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle
            title="Lucro por produto"
            hint="Receita dos itens vendidos no mês menos custo cadastrado no estoque"
          />
          {profitRows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="py-2">Produto</th>
                    <th className="py-2 text-right">Un.</th>
                    <th className="py-2 text-right">Receita</th>
                    <th className="py-2 text-right">Custo</th>
                    <th className="py-2 text-right">Lucro</th>
                  </tr>
                </thead>
                <tbody>
                  {profitRows.map((row) => (
                    <tr key={row.key} className="border-t border-border">
                      <td className="py-2 font-bold">{row.name}</td>
                      <td className="py-2 text-right tabular-nums">{row.units}</td>
                      <td className="py-2 text-right tabular-nums">{brl(row.revenue)}</td>
                      <td className="py-2 text-right tabular-nums">
                        {row.totalCost == null ? "sem custo" : brl(row.totalCost)}
                      </td>
                      <td className="py-2 text-right font-black tabular-nums">
                        {row.profit == null ? "—" : brl(row.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Sem itens vendidos neste mês ainda.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <SectionTitle
            title="Orçamento por categoria"
            hint="Teto mensal de saída por categoria; vazio = sem teto"
          />
          <div className="space-y-3">
            {[
              ...new Set([...CASH_OUT_CATEGORIES, ...Object.keys(financeConfig?.budgets ?? {})]),
            ].map((category) => {
              const usage = budgets.find((row) => row.category === category);
              const spent = categoriesOut.find((row) => row.category === category)?.total ?? 0;
              return (
                <div key={category}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-bold">{category}</span>
                    <span className="flex items-center gap-1.5">
                      <span className="tabular-nums text-muted-foreground">
                        {brl(spent)}
                        {usage ? ` de ${brl(usage.limit)}` : ""}
                      </span>
                      <Input
                        inputMode="decimal"
                        placeholder="Teto"
                        className="h-8 w-24 text-right"
                        value={
                          budgetDraft[category] ??
                          (financeConfig?.budgets[category]
                            ? String(financeConfig.budgets[category])
                            : "")
                        }
                        onChange={(event) =>
                          setBudgetDraft({ ...budgetDraft, [category]: event.target.value })
                        }
                        onBlur={() => {
                          if (budgetDraft[category] != null) void saveBudget(category);
                        }}
                        aria-label={`Teto mensal de ${category}`}
                      />
                    </span>
                  </div>
                  {usage && (
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          usage.over ? "bg-rose-600" : "bg-[#080c16]",
                        )}
                        style={{ width: `${Math.min(100, usage.pct)}%` }}
                      />
                    </div>
                  )}
                  {usage?.over && (
                    <p className="mt-1 text-xs font-bold text-rose-700 dark:text-rose-400">
                      Acima do teto em {brl(usage.spent - usage.limit)} ({usage.pct}%).
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <SectionTitle
            title="Abertura e fechamento de caixa"
            hint="Abrir/fechar acontece no PDV; aqui ficam os últimos fechamentos com a diferença"
          />
          <div className="flex gap-2">
            <Link to="/pdv" className="text-xs font-black text-foreground underline">
              Abrir/fechar no PDV
            </Link>
            <Link to="/closures" className="text-xs font-black text-foreground underline">
              Histórico completo
            </Link>
          </div>
        </div>
        {closures.length ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {closures.map((closure) => (
              <div key={closure.id} className="rounded-xl border border-border p-3 text-sm">
                <p className="font-black">{fmtDate(closure.closure_date)}</p>
                <p className="text-xs text-muted-foreground">
                  Inicial {brl(closure.initial_amount)} · Esperado {brl(closure.expected_cash)} ·
                  Contado {closure.counted_cash == null ? "não contado" : brl(closure.counted_cash)}
                </p>
                <p
                  className={cn(
                    "mt-1 font-black",
                    closure.difference == null
                      ? "text-muted-foreground"
                      : Math.abs(Number(closure.difference)) < 0.01
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-amber-800 dark:text-amber-300",
                  )}
                >
                  {closure.difference == null
                    ? "Diferença não apurada (fechamento automático)"
                    : `Diferença ${brl(closure.difference)}`}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Nenhum fechamento registrado.
          </p>
        )}
      </Card>

      <Card className="p-4">
        <SectionTitle title="Lançamentos do mês" hint={`${monthEntries.length} registro(s)`} />
        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {monthEntries.length ? (
            monthEntries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
              >
                <div className="flex min-w-0 items-start gap-2">
                  {entry.type === "entrada" ? (
                    <ArrowDownCircle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <ArrowUpCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{entry.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {fmtDate(entry.entry_date)}
                      {entry.category ? ` · ${entry.category}` : ""}
                      {entry.payment_method ? ` · ${entry.payment_method}` : ""}
                      {entry.clients?.name ? ` · ${entry.clients.name}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <strong
                    className={cn(
                      "tabular-nums",
                      entry.type === "entrada"
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-700 dark:text-rose-400",
                    )}
                  >
                    {entry.type === "entrada" ? "+" : "-"}
                    {brl(entry.amount)}
                  </strong>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Excluir lançamento"
                    onClick={() => removeEntry(entry.id, entry.description)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-700 dark:text-rose-400" />
                  </Button>
                </div>
              </div>
            ))
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Sem lançamentos neste mês.
            </p>
          )}
        </div>
        {entries.length >= 5000 && (
          <p className="mt-2 text-xs font-bold text-amber-800 dark:text-amber-300">
            Mostrando os 5.000 lançamentos mais recentes; saldos antigos podem ficar fora.
          </p>
        )}
      </Card>

      <Dialog open={entryOpen} onOpenChange={setEntryOpen}>
        <DialogContent className="max-w-lg rounded-3xl">
          <DialogHeader>
            <DialogTitle>Novo lançamento</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={ocrBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                {ocrBusy ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="mr-1.5 h-4 w-4" />
                )}
                {ocrBusy ? "Lendo comprovante…" : "Foto de comprovante"}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleReceiptPhoto(file);
                  event.target.value = "";
                }}
              />
              <span className="self-center text-xs text-muted-foreground">
                A leitura preenche os campos; você confere antes de salvar.
              </span>
            </div>
            {ocrText && (
              <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs text-muted-foreground">
                {ocrText}
              </pre>
            )}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: "entrada", label: "Entrada" },
                  { value: "saida", label: "Saída" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setForm({ ...form, type: option.value, category: "" })}
                  className={cn(
                    "h-11 rounded-xl border-2 text-sm font-black",
                    form.type === option.value
                      ? "border-[#080c16] bg-[#080c16] text-white"
                      : "border-border text-muted-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div>
              <Label>Descrição *</Label>
              <Input
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Valor *</Label>
                <div className="flex gap-1.5">
                  <Input
                    inputMode="decimal"
                    value={form.amount}
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                    placeholder="0,00"
                  />
                  <Button type="button" variant="outline" onClick={() => setKeypadOpen(true)}>
                    Teclado
                  </Button>
                </div>
              </div>
              <div>
                <Label>Data</Label>
                <Input
                  type="date"
                  value={form.entry_date}
                  onChange={(event) => setForm({ ...form, entry_date: event.target.value })}
                />
              </div>
              <div>
                <Label>Categoria</Label>
                <Select
                  value={form.category || "sem-categoria"}
                  onValueChange={(value) =>
                    setForm({ ...form, category: value === "sem-categoria" ? "" : value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sem-categoria">Sem categoria</SelectItem>
                    {cats.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Forma de pagamento</Label>
                <Select
                  value={form.payment_method}
                  onValueChange={(value) => setForm({ ...form, payment_method: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((method) => (
                      <SelectItem key={method} value={method}>
                        {method}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Caixa</Label>
                <Select
                  value={form.box}
                  onValueChange={(value) =>
                    setForm({ ...form, box: value === "pessoal" ? "pessoal" : "decode" })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="decode">Decode</SelectItem>
                    <SelectItem value="pessoal">Pessoal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Observações</Label>
              <Textarea
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEntryOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-[#080c16] font-black text-white"
              disabled={isBusy("save-entry")}
              onClick={saveEntry}
            >
              Salvar lançamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={payableOpen} onOpenChange={setPayableOpen}>
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {editingPayable ? "Editar conta a pagar" : "Nova conta a pagar"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Descrição *</Label>
              <Input
                value={payableForm.description}
                onChange={(event) =>
                  setPayableForm({ ...payableForm, description: event.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Valor *</Label>
                <Input
                  inputMode="decimal"
                  value={payableForm.amount}
                  onChange={(event) =>
                    setPayableForm({ ...payableForm, amount: event.target.value })
                  }
                  placeholder="0,00"
                />
              </div>
              <div>
                <Label>Vencimento</Label>
                <Input
                  type="date"
                  value={payableForm.due_date}
                  onChange={(event) =>
                    setPayableForm({ ...payableForm, due_date: event.target.value })
                  }
                />
              </div>
              <div>
                <Label>Fornecedor</Label>
                <Input
                  value={payableForm.supplier}
                  onChange={(event) =>
                    setPayableForm({ ...payableForm, supplier: event.target.value })
                  }
                />
              </div>
              <div>
                <Label>Categoria</Label>
                <Select
                  value={payableForm.category || "sem-categoria"}
                  onValueChange={(value) =>
                    setPayableForm({
                      ...payableForm,
                      category: value === "sem-categoria" ? "" : value,
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sem-categoria">Sem categoria</SelectItem>
                    {CASH_OUT_CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Observações</Label>
              <Textarea
                value={payableForm.notes}
                onChange={(event) => setPayableForm({ ...payableForm, notes: event.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayableOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-[#080c16] font-black text-white"
              disabled={isBusy("save-payable")}
              onClick={savePayable}
            >
              Salvar conta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {keypadOpen && (
        <NumericKeypad
          open
          title="Valor do lançamento"
          mode="money"
          initialValue={parseMoneyBR(form.amount) ?? 0}
          onClose={() => setKeypadOpen(false)}
          onConfirm={(value) => setForm((current) => ({ ...current, amount: value.toFixed(2) }))}
        />
      )}
    </div>
  );
}
