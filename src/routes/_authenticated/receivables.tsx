import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { useActionGuard } from "@/lib/use-action-guard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { brl, fmtDate } from "@/lib/format";
import {
  describeEdgeError,
  fetchBillingCharge,
  SUMUP_MIN_AMOUNT,
  SUMUP_NOT_CONFIGURED,
  SUMUP_SETUP_STEPS,
} from "@/lib/sumup";
import { STRIPE_NOT_CONFIGURED, STRIPE_SETUP_STEPS } from "@/lib/stripe";
import {
  CHARGE_OPTIONS,
  loadLastChargeMethod,
  recommendedMethod,
  saveLastChargeMethod,
  type ChargeMethod,
} from "@/lib/charge-options";
import { errorMessage } from "@/lib/utils";
import type { Tables } from "@/integrations/supabase/types";
import type { PostgrestError } from "@supabase/supabase-js";
import { toast } from "sonner";
import {
  Check,
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Search,
  Wallet,
  Sparkles,
  Repeat,
  Ban,
  Loader2,
  Copy,
  ExternalLink,
  MessageCircle,
  type LucideIcon,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/receivables")({ component: Page });

type Bucket = "overdue" | "today" | "week" | "month" | "future" | "paid" | "cancelled";

// company_settings.pix_key não consta em types.ts; linha local com os campos usados.
type CompanyPixRow = { pix_key: string | null; whatsapp: string | null };

type ReceivableRow = Tables<"receivables"> & {
  clients: { name: string; whatsapp: string | null } | null;
  orders: { number: number; production_status: string } | null;
  service_contracts: {
    id: string;
    number: number;
    title: string;
    due_day: number | null;
  } | null;
};

type EnrichedReceivable = ReceivableRow & { bucket: Bucket };

type GeneratedChargeLink = {
  methodLabel: string;
  amount: number;
  clientName: string | null;
  orderNumber: number | null;
  /** Link de pagamento (cartão/Stripe). No Pix SumUp não há link. */
  url?: string;
  /** Pix SumUp (artefato): copia-e-cola + validade, QR gerado dele. */
  pixCopyPaste?: string;
  pixValidUntil?: string | null;
  whatsapp: string | null;
};

type ActiveContractRow = Pick<
  Tables<"service_contracts">,
  "id" | "number" | "title" | "amount" | "due_day" | "client_id" | "start_date" | "end_date"
> & { clients: { name: string } | null };

type GenerateBatchResult = { created_count?: number; skipped_count?: number };

// RPC settle_receivable_and_cash não consta em types.ts (Functions).
type SettleReceivableRpc = (
  fn: "settle_receivable_and_cash",
  args: { p_receivable_id: string; p_payment_method: string },
) => Promise<{ data: { already_paid?: boolean } | null; error: PostgrestError | null }>;

const BUCKET_META: Record<Bucket, { label: string; tone: string; icon: LucideIcon; help: string }> =
  {
    overdue: {
      label: "Vencidas",
      tone: "border-red-200 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800",
      icon: AlertTriangle,
      help: "Cobrar com urgência",
    },
    today: {
      label: "Vencem hoje",
      tone: "border-amber-200 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
      icon: Clock,
      help: "Acompanhe o dia",
    },
    week: {
      label: "Próximos 7 dias",
      tone: "border-blue-200 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800",
      icon: CalendarClock,
      help: "Semana atual",
    },
    month: {
      label: "Este mês",
      tone: "border-violet-200 bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800",
      icon: Calendar,
      help: "Vencimentos do mês",
    },
    future: {
      label: "Futuros",
      tone: "border-slate-200 bg-slate-50 text-slate-700 dark:bg-slate-900/40 dark:text-slate-300 dark:border-slate-800",
      icon: Calendar,
      help: "Mais para frente",
    },
    paid: {
      label: "Recebidos",
      tone: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
      icon: CheckCircle2,
      help: "Já pagos",
    },
    cancelled: {
      label: "Canceladas",
      tone: "border-slate-300 bg-slate-100 text-slate-500 dark:bg-slate-900/60 dark:text-slate-400 dark:border-slate-700",
      icon: Ban,
      help: "Fora dos totais — não cobrável",
    },
  };

function isCancelled(r: Pick<ReceivableRow, "status" | "orders">): boolean {
  return r.status === "cancelado" || r.orders?.production_status === "cancelado";
}

function bucketOf(r: Pick<ReceivableRow, "status" | "due_date" | "orders">): Bucket {
  if (r.status === "pago") return "paid";
  if (isCancelled(r)) return "cancelled";
  if (!r.due_date) return "future";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${r.due_date}T00:00:00`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (diffDays < 0) return "overdue";
  if (diffDays === 0) return "today";
  if (diffDays <= 7) return "week";
  if (diffDays <= 30) return "month";
  return "future";
}

function Page() {
  const qc = useQueryClient();
  const { run: runGuarded } = useActionGuard();
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<Bucket | "all">("all");

  // Estado da geração mensal em lote de contratos
  const [batchOpen, setBatchOpen] = useState(false);
  const [targetMonth, setTargetMonth] = useState(() => new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [generating, setGenerating] = useState(false);
  const { data: company } = useQuery({
    queryKey: ["company-settings-pix-billing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_settings")
        .select("pix_key,whatsapp")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as CompanyPixRow | null;
    },
  });

  const { data } = useQuery({
    queryKey: ["receivables"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("receivables")
        .select(
          "*, clients(name, whatsapp), orders(number, production_status), service_contracts(id, number, title, due_day)",
        )
        .order("due_date", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ReceivableRow[];
    },
  });

  // Busca contratos ativos para prévia de geração
  const { data: activeContracts = [] } = useQuery({
    queryKey: ["active-contracts-for-billing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_contracts")
        .select(
          "id, number, title, amount, due_day, client_id, start_date, end_date, clients(name)",
        )
        .in("status", ["aprovado", "ativo"])
        .in("billing_mode", ["mensal_fixo", "misto"])
        .order("number");
      if (error) return [] as ActiveContractRow[];
      return (data ?? []) as ActiveContractRow[];
    },
    enabled: batchOpen,
  });

  // Contratos que ainda não tiveram cobrança gerada para o mês selecionado
  const unbilledContracts = useMemo(() => {
    if (!activeContracts.length) return [];
    const competence = `${targetMonth}-01`;
    const existingContractIds = new Set(
      (data ?? [])
        .filter((r) => r.service_contract_id && r.competence_month?.startsWith(targetMonth))
        .map((r) => r.service_contract_id),
    );
    return activeContracts.filter((c) => {
      if (existingContractIds.has(c.id)) return false;
      const monthStart = `${targetMonth}-01`;
      const [year, month] = targetMonth.split("-").map(Number);
      const daysInMonth = new Date(year, month, 0).getDate();
      const monthEnd = `${targetMonth}-${String(daysInMonth).padStart(2, "0")}`;
      if (c.start_date && c.start_date > monthEnd) return false;
      if (c.end_date && c.end_date < monthStart) return false;
      return true;
    });
  }, [activeContracts, data, targetMonth]);

  const totalUnbilledAmount = useMemo(
    () => unbilledContracts.reduce((acc: number, c) => acc + Number(c.amount || 0), 0),
    [unbilledContracts],
  );

  async function handleGenerateBatch() {
    await runGuarded("generate-invoices", handleGenerateBatchInner);
  }

  async function handleGenerateBatchInner() {
    if (!targetMonth) return toast.error("Selecione o mês de competência.");
    setGenerating(true);

    const [yearStr, monthStr] = targetMonth.split("-");
    const p_year = Number(yearStr);
    const p_month = Number(monthStr);

    try {
      const { data: rpcData, error } = await supabase.rpc("generate_monthly_contract_receivables", {
        p_year,
        p_month,
      });
      if (error) throw error;
      const rpcRes = rpcData as unknown as GenerateBatchResult | null;

      toast.success(
        `${rpcRes?.created_count ?? 0} fatura(s) gerada(s) para ${String(p_month).padStart(2, "0")}/${p_year}. ${rpcRes?.skipped_count ?? 0} já existiam.`,
      );
      setBatchOpen(false);
      await qc.invalidateQueries({ queryKey: ["receivables"] });
      await qc.invalidateQueries({ queryKey: ["active-contracts-for-billing"] });
    } catch (err: unknown) {
      toast.error("Não foi possível gerar as faturas: " + (errorMessage(err) || "erro inesperado"));
    } finally {
      setGenerating(false);
    }
  }

  function chargeByWhatsApp(r: ReceivableRow) {
    if (isCancelled(r)) return toast.error("Cobrança cancelada não pode ser cobrada.");
    const phone = String(r.clients?.whatsapp || "").replace(/\D/g, "");
    if (!phone) return toast.error("Cadastre o WhatsApp do cliente para enviar a cobrança.");
    const pixKey = company?.pix_key?.trim();
    const competence = r.competence_month
      ? new Date(`${r.competence_month}T00:00:00`).toLocaleDateString("pt-BR", {
          month: "long",
          year: "numeric",
        })
      : "";
    const message = [
      `Olá, ${r.clients?.name || "tudo bem"}! Segue a cobrança da Decode Analytics.`,
      r.service_contracts?.title ? `Serviço: ${r.service_contracts.title}` : "",
      competence ? `Referência: ${competence}` : "",
      `Valor: ${brl(r.amount)}`,
      r.due_date ? `Vencimento: ${fmtDate(r.due_date)}` : "",
      pixKey ? `Chave PIX: ${pixKey}` : "Solicite a chave PIX para concluir o pagamento.",
      "Após o pagamento, envie o comprovante por aqui. Obrigado!",
    ]
      .filter(Boolean)
      .join("\\n");
    window.open(
      `https://wa.me/55${phone.replace(/^55/, "")}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  const [sumupBusy, setSumupBusy] = useState<string | null>(null);
  const [sumupSetupOpen, setSumupSetupOpen] = useState(false);
  const [stripeBusy, setStripeBusy] = useState<string | null>(null);
  const [stripeSetupOpen, setStripeSetupOpen] = useState(false);
  const [chargeTarget, setChargeTarget] = useState<ReceivableRow | null>(null);
  const [generatedLink, setGeneratedLink] = useState<GeneratedChargeLink | null>(null);

  // Mostra o link gerado num diálogo (URL visível/selecionável). A cópia
  // automática é bônus: se falhar, o link continua na tela.
  async function showGeneratedLink(link: GeneratedChargeLink) {
    setGeneratedLink(link);
    const copyText = link.pixCopyPaste ?? link.url ?? "";
    try {
      await navigator.clipboard.writeText(copyText);
      toast.success(
        link.pixCopyPaste
          ? "Pix criado e copia-e-cola copiado. Mostre o QR ou envie ao cliente."
          : "Link criado e copiado. Confira e envie ao cliente.",
      );
    } catch {
      toast.success(
        link.pixCopyPaste
          ? "Pix criado. Copie pelo botão do diálogo."
          : "Link criado. Copie pelo botão do diálogo.",
      );
    }
  }

  // QR do Pix SumUp gerado do copia-e-cola (a imagem da API pode exigir
  // autenticação; o copia-e-cola é a fonte confiável).
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string | null>(null);
  useEffect(() => {
    const code = generatedLink?.pixCopyPaste;
    if (!code) {
      setPixQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(code, { width: 280, margin: 2 })
      .then((url) => {
        if (!cancelled) setPixQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPixQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [generatedLink?.pixCopyPaste]);
  const [lastMethod, setLastMethod] = useState<ChargeMethod | null>(() =>
    typeof window === "undefined" ? null : loadLastChargeMethod(window.localStorage),
  );

  async function chargeByPixDirect(r: ReceivableRow) {
    const pixKey = company?.pix_key?.trim();
    if (!pixKey) {
      toast.error("Chave Pix não configurada em Configurações.");
      return;
    }
    const text = `Decode Analytics\nValor: ${brl(r.amount)}\nChave Pix: ${pixKey}`;
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    toast.success("Cobrança Pix copiada. Envie ao cliente e dê baixa ao confirmar o recebimento.");
  }

  function chooseChargeMethod(method: ChargeMethod) {
    const r = chargeTarget;
    if (!r) return;
    saveLastChargeMethod(window.localStorage, method);
    setLastMethod(method);
    setChargeTarget(null);
    if (method === "pix") void chargeByPixDirect(r);
    else if (method === "sumup-pix") void chargeBySumUp(r, "pix");
    else if (method === "sumup-card") void chargeBySumUp(r, "card");
    else void chargeByStripe(r);
  }

  async function chargeByStripe(r: ReceivableRow) {
    if (stripeBusy) return;
    if (isCancelled(r)) return toast.error("Cobrança cancelada não pode ser cobrada.");
    setStripeBusy(r.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("Sessão expirada. Entre de novo para cobrar.");
        return;
      }
      // Cobrança roda na Vercel (/api/billing/*), com a sessão do admin.
      const { ok, payload } = await fetchBillingCharge(
        "/api/billing/stripe-checkout",
        { receivableId: r.id },
        session.access_token,
      );
      if (payload.code === STRIPE_NOT_CONFIGURED) {
        setStripeSetupOpen(true);
        return;
      }
      if (!ok || payload.error || !payload.paymentUrl) {
        toast.error(describeEdgeError(payload, "Não foi possível criar a cobrança Stripe."));
        return;
      }
      await showGeneratedLink({
        methodLabel: "Stripe — Pix e cartão",
        amount: Number(r.amount),
        clientName: r.clients?.name ?? null,
        orderNumber: r.orders?.number ?? null,
        url: payload.paymentUrl,
        whatsapp: r.clients?.whatsapp ?? null,
      });
    } finally {
      setStripeBusy(null);
    }
  }

  async function chargeBySumUp(r: ReceivableRow, method: "pix" | "card") {
    if (sumupBusy) return;
    if (isCancelled(r)) return toast.error("Cobrança cancelada não pode ser cobrada.");
    if (Number(r.amount) < SUMUP_MIN_AMOUNT) {
      return toast.error(
        `A SumUp só aceita cobrança a partir de ${brl(SUMUP_MIN_AMOUNT)}. Esta conta é de ${brl(r.amount)}.`,
      );
    }
    setSumupBusy(r.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("Sessão expirada. Entre de novo para cobrar.");
        return;
      }
      // Cobrança roda na Vercel (/api/billing/*), com a sessão do admin.
      // O corpo com `code` vem mesmo em erro HTTP — é daqui que sai o
      // SUMUP_NOT_CONFIGURED e o código que a SumUp recusou.
      const { ok, payload } = await fetchBillingCharge(
        "/api/billing/sumup-checkout",
        { receivableId: r.id, method, redirectUrl: `${window.location.origin}/receivables` },
        session.access_token,
      );
      if (payload.code === SUMUP_NOT_CONFIGURED) {
        setSumupSetupOpen(true);
        return;
      }
      if (method === "pix") {
        if (!ok || payload.error || !payload.pixCopyPaste) {
          toast.error(describeEdgeError(payload, "Não foi possível gerar o Pix SumUp."));
          return;
        }
        await showGeneratedLink({
          methodLabel: "SumUp Pix",
          amount: Number(r.amount),
          clientName: r.clients?.name ?? null,
          orderNumber: r.orders?.number ?? null,
          pixCopyPaste: payload.pixCopyPaste,
          pixValidUntil: payload.pixValidUntil ?? null,
          whatsapp: r.clients?.whatsapp ?? null,
        });
        return;
      }
      if (!ok || payload.error || !payload.paymentUrl) {
        toast.error(describeEdgeError(payload, "Não foi possível criar a cobrança SumUp."));
        return;
      }
      await showGeneratedLink({
        methodLabel: "SumUp cartão",
        amount: Number(r.amount),
        clientName: r.clients?.name ?? null,
        orderNumber: r.orders?.number ?? null,
        url: payload.paymentUrl,
        whatsapp: r.clients?.whatsapp ?? null,
      });
    } finally {
      setSumupBusy(null);
    }
  }

  async function markPaid(r: ReceivableRow) {
    if (isCancelled(r)) return toast.error("Cobrança cancelada não pode ser baixada.");
    if (!confirm(`Confirmar recebimento de ${brl(r.amount)} e lançar baixa no caixa?`)) return;

    const settleRpc = supabase.rpc as unknown as SettleReceivableRpc;
    const { data: paymentData, error: paymentError } = await settleRpc(
      "settle_receivable_and_cash",
      { p_receivable_id: r.id, p_payment_method: r.payment_method || "pix" },
    );
    if (paymentError) return toast.error(paymentError.message);
    toast.success(
      paymentData?.already_paid
        ? "Esta cobrança já estava baixada no caixa."
        : "Recebimento confirmado e baixado no caixa!",
    );
    qc.invalidateQueries({ queryKey: ["receivables"] });
    qc.invalidateQueries({ queryKey: ["cash"] });
    qc.invalidateQueries({ queryKey: ["orders"] });
  }

  const enriched = useMemo(
    () =>
      (data ?? []).map((r) => ({
        ...r,
        bucket: bucketOf(r),
      })),
    [data],
  );

  const buckets = useMemo(() => {
    const acc: Record<Bucket, { rows: EnrichedReceivable[]; total: number }> = {
      overdue: { rows: [], total: 0 },
      today: { rows: [], total: 0 },
      week: { rows: [], total: 0 },
      month: { rows: [], total: 0 },
      future: { rows: [], total: 0 },
      paid: { rows: [], total: 0 },
      cancelled: { rows: [], total: 0 },
    };
    for (const r of enriched) {
      acc[r.bucket as Bucket].rows.push(r);
      acc[r.bucket as Bucket].total += Number(r.amount || 0);
    }
    return acc;
  }, [enriched]);

  const totalPending =
    buckets.overdue.total +
    buckets.today.total +
    buckets.week.total +
    buckets.month.total +
    buckets.future.total;

  const orderedBuckets: Bucket[] = [
    "overdue",
    "today",
    "week",
    "month",
    "future",
    "paid",
    "cancelled",
  ];

  const visibleRows = enriched.filter((r) => {
    const matchBucket = active === "all" || r.bucket === active;
    if (!matchBucket) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      String(r.clients?.name || "")
        .toLowerCase()
        .includes(term) ||
      String(r.orders?.number || "").includes(term) ||
      String(r.service_contracts?.number || "").includes(term) ||
      String(r.service_contracts?.title || "")
        .toLowerCase()
        .includes(term) ||
      String(r.notes || "")
        .toLowerCase()
        .includes(term)
    );
  });

  const grouped = useMemo(() => {
    const g: Record<Bucket, EnrichedReceivable[]> = {
      overdue: [],
      today: [],
      week: [],
      month: [],
      future: [],
      paid: [],
      cancelled: [],
    };
    for (const r of visibleRows) g[r.bucket as Bucket].push(r);
    return g;
  }, [visibleRows]);

  return (
    <div className="space-y-4">
      {/* Header com Totais Destacados */}
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
        <Card className="p-4 sm:p-5 bg-gradient-to-br from-red-500 to-red-600 text-white border-0 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wide opacity-90">Vencidas</span>
          </div>
          <p className="text-2xl sm:text-3xl font-black">{brl(buckets.overdue.total)}</p>
          <p className="text-xs mt-1 opacity-90">{buckets.overdue.rows.length} cobrança(s)</p>
        </Card>
        <Card className="p-4 sm:p-5 bg-gradient-to-br from-primary to-primary/80 text-primary-foreground border-0 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Wallet className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wide opacity-90">
              A receber (total pendente)
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-black">{brl(totalPending)}</p>
          <p className="text-xs mt-1 opacity-90">
            {buckets.overdue.rows.length +
              buckets.today.rows.length +
              buckets.week.rows.length +
              buckets.month.rows.length +
              buckets.future.rows.length}{" "}
            pendente(s)
          </p>
        </Card>
        <Card className="p-4 sm:p-5 bg-gradient-to-br from-emerald-500 to-emerald-600 text-white border-0 shadow-sm sm:col-span-2 md:col-span-1">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wide opacity-90">
              Já recebidas
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-black">{brl(buckets.paid.total)}</p>
          <p className="text-xs mt-1 opacity-90">{buckets.paid.rows.length} cobrança(s)</p>
        </Card>
      </div>

      {/* Barra de Ações: Busca, Lançar Mensalidades e Filtros */}
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por cliente, OS ou contrato..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Botão de Lançar Mensalidades de Contratos com 1 Clique */}
        <Button
          onClick={() => setBatchOpen(true)}
          className="bg-primary text-primary-foreground shadow-sm flex items-center gap-2"
        >
          <Sparkles className="w-4 h-4 text-yellow-300" />
          <span>Gerar Faturas do Mês</span>
        </Button>
      </div>

      {/* Filtros em Abas Touch-Friendly */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          onClick={() => setActive("all")}
          className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
            active === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-card hover:border-primary/40 text-muted-foreground"
          }`}
        >
          Todos ({data?.length ?? 0})
        </button>
        {orderedBuckets.map((b) => {
          const meta = BUCKET_META[b];
          const n = buckets[b].rows.length;
          return (
            <button
              key={b}
              onClick={() => setActive(active === b ? "all" : b)}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                active === b
                  ? "border-primary bg-primary text-primary-foreground"
                  : `${meta.tone} hover:brightness-95`
              }`}
            >
              {meta.label} · {n}
            </button>
          );
        })}
      </div>

      {/* Lista agrupada em cards responsivos */}
      <div className="space-y-4">
        {orderedBuckets.map((b) => {
          const rows = grouped[b];
          if (!rows.length) return null;
          const meta = BUCKET_META[b];
          const Icon = meta.icon;
          return (
            <section key={b} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border ${meta.tone}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="font-bold text-sm">{meta.label}</h3>
                    <p className="text-xs text-muted-foreground">{meta.help}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">{rows.length} cobrança(s)</p>
                  <p className="font-bold font-mono text-sm">
                    {brl(rows.reduce((s, r) => s + Number(r.amount || 0), 0))}
                  </p>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {rows.map((r) => {
                  const overdueDays =
                    b === "overdue" && r.due_date
                      ? Math.round(
                          (Date.now() - new Date(`${r.due_date}T00:00:00`).getTime()) / 86400000,
                        )
                      : 0;
                  const isContract = Boolean(r.service_contracts?.number);

                  return (
                    <Card
                      key={r.id}
                      className={`p-3.5 sm:p-4 hover:shadow-md transition-shadow border-border/80 ${b === "cancelled" ? "opacity-70" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="min-w-0">
                          <p className="font-bold truncate text-foreground">
                            {r.clients?.name || "Cliente não informado"}
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            {isContract ? (
                              <Badge
                                variant="outline"
                                className="bg-primary/10 text-primary border-primary/30 text-[10px] flex items-center gap-1"
                              >
                                <Repeat className="w-2.5 h-2.5" />
                                Contrato #{r.service_contracts?.number}
                              </Badge>
                            ) : r.orders?.number ? (
                              <Badge variant="outline" className="text-[10px]">
                                OS #{r.orders.number}
                              </Badge>
                            ) : null}

                            {r.service_contracts?.title && (
                              <span className="text-xs text-muted-foreground truncate max-w-[180px]">
                                {r.service_contracts.title}
                              </span>
                            )}
                          </div>
                        </div>
                        <Badge variant="outline" className={`shrink-0 ${meta.tone}`}>
                          {b === "overdue" ? `${overdueDays}d atraso` : meta.label}
                        </Badge>
                      </div>

                      <div className="flex items-end justify-between gap-2 pt-2 border-t border-border/60">
                        <div>
                          {r.competence_month && (
                            <div className="mb-1">
                              <p className="text-[10px] uppercase text-muted-foreground tracking-wide font-medium">
                                Competência
                              </p>
                              <p className="text-xs font-semibold text-primary">
                                {fmtDate(r.competence_month)}
                              </p>
                            </div>
                          )}
                          <p className="text-[10px] uppercase text-muted-foreground tracking-wide font-medium">
                            Vencimento
                          </p>
                          <p className="text-sm font-semibold">{fmtDate(r.due_date)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] uppercase text-muted-foreground tracking-wide font-medium">
                            Valor
                          </p>
                          <p className="text-lg font-black font-mono text-primary">
                            {brl(r.amount)}
                          </p>
                        </div>
                      </div>

                      {b !== "paid" && b !== "cancelled" && r.service_contracts?.number && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full mt-3"
                          onClick={() => chargeByWhatsApp(r)}
                        >
                          Enviar cobrança via WhatsApp
                        </Button>
                      )}
                      {b !== "paid" && b !== "cancelled" && (
                        <Button
                          size="sm"
                          className="w-full mt-3 min-h-11"
                          disabled={sumupBusy === r.id || stripeBusy === r.id}
                          onClick={() => setChargeTarget(r)}
                        >
                          {sumupBusy === r.id || stripeBusy === r.id
                            ? "Gerando cobrança…"
                            : "Cobrar"}
                        </Button>
                      )}
                      {b !== "paid" && b !== "cancelled" && (
                        <Button
                          size="sm"
                          className="w-full mt-3 bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                          onClick={() => markPaid(r)}
                        >
                          <Check className="w-4 h-4 mr-1.5" />
                          Dar baixa no caixa
                        </Button>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          );
        })}

        {!visibleRows.length && (
          <Card className="p-12 text-center text-muted-foreground">
            <Wallet className="mx-auto w-10 h-10 text-muted-foreground/40 mb-2" />
            <p className="font-medium">Nenhuma cobrança encontrada no filtro atual.</p>
          </Card>
        )}
      </div>

      <Dialog open={Boolean(chargeTarget)} onOpenChange={(open) => !open && setChargeTarget(null)}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Cobrar {chargeTarget ? brl(chargeTarget.amount) : ""} — por onde?
            </DialogTitle>
            <DialogDescription>
              Escolha o jeito de cobrar. A gente lembra sua última escolha.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {CHARGE_OPTIONS.map((option) => {
              const recommended =
                option.method === recommendedMethod(Boolean(company?.pix_key?.trim()));
              return (
                <button
                  key={option.method}
                  type="button"
                  onClick={() => chooseChargeMethod(option.method)}
                  className="w-full rounded-xl border p-3 text-left transition hover:border-primary/60 min-h-11"
                >
                  <span className="flex items-center gap-2 font-bold">
                    {option.title}
                    {recommended && <Badge>Recomendado</Badge>}
                    {lastMethod === option.method && <Badge variant="outline">Última usada</Badge>}
                  </span>
                  <span className="mt-1 block text-sm">{option.description}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {option.detail}
                  </span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(generatedLink)}
        onOpenChange={(open) => !open && setGeneratedLink(null)}
      >
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {generatedLink?.pixCopyPaste
                ? "Pix criado — mostre o QR Code"
                : "Link de cobrança criado"}
            </DialogTitle>
            <DialogDescription>
              {generatedLink
                ? `${generatedLink.methodLabel} · ${brl(generatedLink.amount)}` +
                  (generatedLink.clientName ? ` · ${generatedLink.clientName}` : "") +
                  (generatedLink.orderNumber ? ` · OS #${generatedLink.orderNumber}` : "")
                : ""}
            </DialogDescription>
          </DialogHeader>
          {generatedLink && (
            <div className="space-y-3">
              {generatedLink.pixCopyPaste ? (
                <>
                  {pixQrDataUrl ? (
                    <img
                      src={pixQrDataUrl}
                      alt="QR Code Pix para pagamento"
                      className="mx-auto h-56 w-56 rounded-xl bg-white p-2"
                    />
                  ) : (
                    <p className="text-center text-sm text-muted-foreground">
                      Gerando o QR Code… o copia-e-cola abaixo já funciona.
                    </p>
                  )}
                  <textarea
                    readOnly
                    value={generatedLink.pixCopyPaste}
                    aria-label="Pix copia e cola"
                    rows={3}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full rounded-md border bg-transparent p-3 text-xs break-all"
                  />
                  {generatedLink.pixValidUntil && (
                    <p className="text-xs text-muted-foreground">
                      Válido até{" "}
                      {new Date(generatedLink.pixValidUntil).toLocaleString("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                      })}
                      .
                    </p>
                  )}
                </>
              ) : (
                <Input
                  readOnly
                  value={generatedLink.url ?? ""}
                  aria-label="Link de pagamento"
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-h-11 text-sm"
                />
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                {generatedLink.url && (
                  <Button asChild className="min-h-11">
                    <a href={generatedLink.url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="mr-2 h-4 w-4" /> Abrir link
                    </a>
                  </Button>
                )}
                <Button
                  type="button"
                  variant={generatedLink.pixCopyPaste ? "default" : "outline"}
                  className="min-h-11"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        generatedLink.pixCopyPaste ?? generatedLink.url ?? "",
                      );
                      toast.success(
                        generatedLink.pixCopyPaste ? "Pix copia-e-cola copiado." : "Link copiado.",
                      );
                    } catch {
                      toast.error(
                        "Não consegui copiar. Selecione o texto acima e copie manualmente.",
                      );
                    }
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" />{" "}
                  {generatedLink.pixCopyPaste ? "Copiar Pix copia-e-cola" : "Copiar link"}
                </Button>
                {generatedLink.whatsapp && (
                  <Button asChild variant="outline" className="min-h-11 sm:col-span-2">
                    <a
                      href={`https://wa.me/55${generatedLink.whatsapp.replace(/\D/g, "").replace(/^55/, "")}?text=${encodeURIComponent(
                        generatedLink.pixCopyPaste
                          ? `Olá${generatedLink.clientName ? `, ${generatedLink.clientName}` : ""}! Segue o Pix da Decode Analytics no valor de ${brl(generatedLink.amount)}. Copia-e-cola: ${generatedLink.pixCopyPaste}`
                          : `Olá${generatedLink.clientName ? `, ${generatedLink.clientName}` : ""}! Segue o link de pagamento da Decode Analytics (${generatedLink.methodLabel}) no valor de ${brl(generatedLink.amount)}: ${generatedLink.url}`,
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="mr-2 h-4 w-4" /> Enviar no WhatsApp
                    </a>
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {generatedLink.pixCopyPaste
                  ? "Aguardando o pagamento: a baixa no caixa acontece sozinha quando o Pix confirmar."
                  : "A baixa no caixa acontece sozinha quando o pagamento for confirmado."}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => setGeneratedLink(null)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={sumupSetupOpen} onOpenChange={setSumupSetupOpen}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>Ligar a SumUp (uma vez só)</DialogTitle>
            <DialogDescription>
              A chave fica só no servidor, nunca no site nem no chat. Sem ela, o resto continua
              funcionando normalmente.
            </DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {SUMUP_SETUP_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <DialogFooter>
            <Button onClick={() => setSumupSetupOpen(false)}>Entendi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={stripeSetupOpen} onOpenChange={setStripeSetupOpen}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>Ligar a Stripe (uma vez só)</DialogTitle>
            <DialogDescription>
              As chaves ficam só no servidor, nunca no site nem no chat. Sem elas, o resto continua
              funcionando normalmente.
            </DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {STRIPE_SETUP_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <DialogFooter>
            <Button onClick={() => setStripeSetupOpen(false)}>Entendi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Lançamento em Lote de Cobranças Mensais */}
      <Dialog open={batchOpen} onOpenChange={setBatchOpen}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              Lançar Mensalidades de Contratos Ativos
            </DialogTitle>
            <DialogDescription>
              Gere com 1 clique todas as cobranças recorrentes dos contratos ativos para o mês de
              competência selecionado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label>Mês de Competência</Label>
              <Input
                type="month"
                value={targetMonth}
                onChange={(e) => setTargetMonth(e.target.value)}
                className="mt-1"
              />
            </div>

            <div className="rounded-xl border bg-muted/40 p-3.5 space-y-2 text-sm">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Contratos ativos cadastrados:</span>
                <span className="font-bold">{activeContracts.length}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Já gerados para este mês:</span>
                <span className="font-bold text-emerald-600">
                  {activeContracts.length - unbilledContracts.length}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t font-semibold">
                <span>Novas cobranças a lançar:</span>
                <span className="text-primary font-bold">
                  {unbilledContracts.length} ({brl(totalUnbilledAmount)})
                </span>
              </div>
            </div>

            {unbilledContracts.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Contratos que serão lançados:
                </p>
                {unbilledContracts.map((c) => (
                  <div
                    key={c.id}
                    className="flex justify-between text-xs p-1.5 rounded-lg bg-card border"
                  >
                    <span className="truncate max-w-[220px]">
                      #{c.number} · {c.clients?.name} ({c.title})
                    </span>
                    <span className="font-mono font-semibold text-primary">
                      {brl(c.amount)} · dia {c.due_day || 10}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setBatchOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handleGenerateBatch}
              disabled={generating || unbilledContracts.length === 0}
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Gerando cobranças...
                </>
              ) : (
                `Lançar ${unbilledContracts.length} Cobrança(s)`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
