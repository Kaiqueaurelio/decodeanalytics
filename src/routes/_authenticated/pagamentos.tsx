// Pagamentos: gerar e gerenciar cobranças sem sair do app. Toda cobrança
// é uma conta a receber rastreável; link/QR gerados ficam salvos nela
// (charge_*) para reabrir depois. Status pago só com confirmação do
// provedor (webhook/polling) ou baixa manual explícita.
import { waMeLink } from "@/lib/whatsapp";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import QRCode from "qrcode";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { brl, fmtDate, parseMoneyBR } from "@/lib/format";
import { describeEdgeError, fetchBillingCharge } from "@/lib/sumup";
import { ChargeFlowDialogs, type ChargeTarget } from "@/components/billing/ChargeFlow";
import { SettleMethodPicker } from "@/components/billing/SettleMethodPicker";
import {
  defaultManualSettleMethod,
  manualSettleLabel,
  type ManualSettleMethod,
} from "@/lib/manual-settle";

export const Route = createFileRoute("/_authenticated/pagamentos")({ component: Page });

type PaymentRow = {
  id: string;
  amount: number;
  status: string;
  due_date: string | null;
  notes: string | null;
  payment_method: string | null;
  created_at: string;
  charge_provider: string | null;
  charge_method: string | null;
  charge_checkout_id: string | null;
  charge_url: string | null;
  charge_pix_code: string | null;
  charge_status: string | null;
  charge_created_at: string | null;
  charge_expires_at: string | null;
  clients: { name: string; whatsapp: string | null } | null;
  orders: { number: number; production_status: string } | null;
};

function statusLabel(r: PaymentRow): { label: string; tone: string } {
  if (r.status === "pago") return { label: "Pago", tone: "bg-emerald-100 text-emerald-800" };
  if (r.status === "cancelado" || r.orders?.production_status === "cancelado")
    return { label: "Cancelado", tone: "bg-slate-200 text-slate-600" };
  if (r.charge_expires_at && new Date(r.charge_expires_at) < new Date() && r.charge_checkout_id)
    return { label: "Link expirado — gerar novo", tone: "bg-amber-100 text-amber-800" };
  if (r.charge_checkout_id)
    return { label: "Aguardando pagamento", tone: "bg-blue-100 text-blue-800" };
  return { label: "Pendente (sem cobrança gerada)", tone: "bg-slate-100 text-slate-700" };
}

function methodLabel(r: PaymentRow): string {
  if (!r.charge_provider) return r.payment_method || "—";
  if (r.charge_provider === "stripe") return "Stripe";
  if (r.charge_method === "card") return "SumUp cartão";
  return "SumUp Pix";
}

function Page() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"todas" | "pendentes" | "pagas" | "canceladas">("todas");
  const [chargeTarget, setChargeTarget] = useState<ChargeTarget | null>(null);
  const [qrRow, setQrRow] = useState<PaymentRow | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PaymentRow | null>(null);
  const [settleTarget, setSettleTarget] = useState<PaymentRow | null>(null);
  const [settleMethod, setSettleMethod] = useState<ManualSettleMethod>("pix");
  const [busyAction, setBusyAction] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ amount: "", description: "", clientName: "", whatsapp: "" });

  const { data, isLoading } = useQuery({
    queryKey: ["pagamentos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("receivables")
        .select("*, clients(name, whatsapp), orders(number, production_status)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as PaymentRow[];
    },
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data ?? []).filter((r) => {
      if (filter === "pendentes" && r.status !== "pendente") return false;
      if (filter === "pagas" && r.status !== "pago") return false;
      if (filter === "canceladas" && r.status !== "cancelado") return false;
      if (!term) return true;
      return (
        (r.clients?.name ?? "").toLowerCase().includes(term) ||
        (r.notes ?? "").toLowerCase().includes(term) ||
        String(r.orders?.number ?? "").includes(term)
      );
    });
  }, [data, search, filter]);

  const pendingTotal = (data ?? [])
    .filter((r) => r.status === "pendente")
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);

  function targetOf(r: PaymentRow): ChargeTarget {
    return {
      receivableId: r.id,
      amount: Number(r.amount),
      clientName: r.clients?.name ?? null,
      orderNumber: r.orders?.number ?? null,
      whatsapp: r.clients?.whatsapp ?? null,
    };
  }

  async function createAvulsa() {
    const amount = parseMoneyBR(form.amount);
    if (!amount || amount <= 0) return toast.error("Informe um valor válido.");
    if (!form.description.trim()) return toast.error("Informe a descrição da cobrança.");
    setCreating(true);
    try {
      const clientName = form.clientName.trim() || "Cliente avulso";
      let clientId: string | null = null;
      const { data: existing } = await supabase
        .from("clients")
        .select("id")
        .ilike("name", clientName)
        .limit(1)
        .maybeSingle();
      if (existing?.id) {
        clientId = existing.id;
      } else {
        const { data: created, error } = await supabase
          .from("clients")
          .insert({ name: clientName, whatsapp: form.whatsapp.trim() || null })
          .select("id")
          .single();
        if (error) throw error;
        clientId = created.id;
      }
      const due = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const { data: receivable, error } = await supabase
        .from("receivables")
        .insert({
          client_id: clientId,
          amount,
          due_date: due,
          status: "pendente",
          payment_method: "Cobrança avulsa",
          notes: form.description.trim(),
        })
        .select("id")
        .single();
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["pagamentos"] });
      qc.invalidateQueries({ queryKey: ["receivables"] });
      setNewOpen(false);
      setForm({ amount: "", description: "", clientName: "", whatsapp: "" });
      setChargeTarget({
        receivableId: receivable.id,
        amount,
        clientName,
        orderNumber: null,
        whatsapp: form.whatsapp.trim() || null,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui criar a cobrança.");
    } finally {
      setCreating(false);
    }
  }

  async function openQr(r: PaymentRow) {
    if (!r.charge_pix_code) return;
    setQrRow(r);
    setQrDataUrl(null);
    try {
      setQrDataUrl(await QRCode.toDataURL(r.charge_pix_code, { width: 280, margin: 2 }));
    } catch {
      setQrDataUrl(null);
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copiado.`);
    } catch {
      toast.error("Não consegui copiar automaticamente.");
    }
  }

  function sendWhatsApp(r: PaymentRow) {
    const phone = String(r.clients?.whatsapp || "").replace(/\D/g, "");
    if (!phone) return toast.error("Cliente sem WhatsApp cadastrado.");
    const charge = r.charge_pix_code
      ? `Pix copia-e-cola: ${r.charge_pix_code}`
      : r.charge_url
        ? `Link de pagamento: ${r.charge_url}`
        : "";
    if (!charge) return toast.error("Gere a cobrança primeiro.");
    const text = `Olá${r.clients?.name ? `, ${r.clients.name}` : ""}! Segue a cobrança da Decode Analytics no valor de ${brl(r.amount)}. ${charge}`;
    window.open(waMeLink(text, r.clients?.whatsapp), "_blank", "noopener,noreferrer");
  }

  async function checkStatus(r: PaymentRow) {
    if (!r.charge_checkout_id || !r.charge_provider) return;
    setChecking(r.id);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return toast.error("Sessão expirada. Entre de novo.");
      const isStripe = r.charge_provider === "stripe";
      const { ok, payload } = await fetchBillingCharge(
        isStripe ? "/api/billing/stripe-checkout" : "/api/billing/sumup-checkout",
        isStripe
          ? { action: "status", sessionId: r.charge_checkout_id }
          : { action: "status", checkoutId: r.charge_checkout_id },
        session.access_token,
      );
      if (!ok) return toast.error(describeEdgeError(payload, "Não foi possível conferir agora."));
      if (payload.paid) {
        toast.success("Pagamento confirmado pelo provedor — baixa feita.");
      } else {
        toast.info(`Ainda não pago (status no provedor: ${payload.status ?? "pendente"}).`);
      }
      qc.invalidateQueries({ queryKey: ["pagamentos"] });
      qc.invalidateQueries({ queryKey: ["receivables"] });
      qc.invalidateQueries({ queryKey: ["cash"] });
    } finally {
      setChecking(null);
    }
  }

  // Cancelar: diálogo próprio (confirm() nativo falha em alguns
  // navegadores/webviews). Tenta desativar no provedor sem bloquear o
  // cancelamento local.
  async function doCancelCharge(r: PaymentRow) {
    if (r.status === "pago") return toast.error("Cobrança paga não pode ser cancelada.");
    setBusyAction(true);
    try {
      let providerNote = "";
      if (r.charge_checkout_id && r.charge_provider) {
        try {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.access_token) {
            const isStripe = r.charge_provider === "stripe";
            const { ok } = await fetchBillingCharge(
              isStripe ? "/api/billing/stripe-checkout" : "/api/billing/sumup-checkout",
              isStripe
                ? { action: "cancel", sessionId: r.charge_checkout_id }
                : { action: "cancel", checkoutId: r.charge_checkout_id },
              session.access_token,
            );
            providerNote = ok
              ? " Link/QR desativado no provedor."
              : " Não consegui desativar no provedor; o link pode seguir válido até expirar.";
          }
        } catch {
          providerNote =
            " Não consegui desativar no provedor; o link pode seguir válido até expirar.";
        }
      }
      const { data: updated, error } = await supabase
        .from("receivables")
        .update({ status: "cancelado", cancelled_at: new Date().toISOString() } as never)
        .eq("id", r.id)
        .neq("status", "pago")
        .select("id");
      if (error) return toast.error(error.message);
      if (!updated?.length)
        return toast.error("Nada foi cancelado: a cobrança pode já estar paga ou cancelada.");
      toast.success(`Cobrança cancelada.${providerNote}`);
      setCancelTarget(null);
      qc.invalidateQueries({ queryKey: ["pagamentos"] });
      qc.invalidateQueries({ queryKey: ["receivables"] });
    } finally {
      setBusyAction(false);
    }
  }

  async function doManualSettle(r: PaymentRow) {
    setBusyAction(true);
    try {
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ error: { message: string } | null }>;
      const { error } = await rpc("settle_receivable_and_cash", {
        p_receivable_id: r.id,
        p_payment_method: settleMethod,
      });
      if (error) return toast.error(error.message);
      toast.success(
        `Recebimento em ${manualSettleLabel(settleMethod).toLowerCase()} confirmado e baixado no caixa.`,
      );
      setSettleTarget(null);
      qc.invalidateQueries({ queryKey: ["pagamentos"] });
      qc.invalidateQueries({ queryKey: ["receivables"] });
      qc.invalidateQueries({ queryKey: ["cash"] });
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Pagamentos</h1>
          <p className="text-sm text-muted-foreground">
            Gere e gerencie cobranças sem sair do app. Pendente: {isLoading ? "—" : brl(pendingTotal)}
          </p>
        </div>
        <Button className="min-h-11" onClick={() => setNewOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> Nova cobrança
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente, descrição ou OS"
            className="min-h-11 pl-9"
          />
        </div>
        {(
          [
            ["todas", "Todas"],
            ["pendentes", "Pendentes"],
            ["pagas", "Pagas"],
            ["canceladas", "Canceladas"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            variant={filter === value ? "default" : "outline"}
            className="min-h-11"
            onClick={() => setFilter(value)}
          >
            {label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando cobranças…</p>
      ) : !rows.length ? (
        <Card className="p-10 text-center text-muted-foreground">Nenhuma cobrança aqui ainda.</Card>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const status = statusLabel(r);
            const open = r.status === "pendente";
            return (
              <Card key={r.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold">
                      {r.clients?.name || "Cliente"}
                      {r.orders?.number ? ` · OS #${r.orders.number}` : ""}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {r.notes || "Cobrança"} · {methodLabel(r)} · criada em{" "}
                      {fmtDate(r.created_at.slice(0, 10))}
                      {r.due_date ? ` · vencimento ${fmtDate(r.due_date)}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black">{brl(r.amount)}</p>
                    <Badge className={status.tone}>{status.label}</Badge>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {open && (
                    <Button
                      size="sm"
                      className="min-h-11"
                      onClick={() => setChargeTarget(targetOf(r))}
                    >
                      {r.charge_checkout_id ? "Gerar novo link/QR" : "Cobrar"}
                    </Button>
                  )}
                  {r.charge_pix_code && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => void openQr(r)}
                      >
                        <QrCode className="mr-1.5 h-4 w-4" /> Ver QR Pix
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => void copyText(r.charge_pix_code!, "Pix copia-e-cola")}
                      >
                        <Copy className="mr-1.5 h-4 w-4" /> Copiar Pix
                      </Button>
                    </>
                  )}
                  {r.charge_url && (
                    <>
                      <Button asChild size="sm" variant="outline" className="min-h-11">
                        <a href={r.charge_url} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="mr-1.5 h-4 w-4" /> Abrir link
                        </a>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        onClick={() => void copyText(r.charge_url!, "Link")}
                      >
                        <Copy className="mr-1.5 h-4 w-4" /> Copiar link
                      </Button>
                    </>
                  )}
                  {(r.charge_url || r.charge_pix_code) && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => sendWhatsApp(r)}
                    >
                      <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
                    </Button>
                  )}
                  {open && r.charge_checkout_id && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      disabled={checking === r.id}
                      onClick={() => void checkStatus(r)}
                    >
                      <RefreshCw className="mr-1.5 h-4 w-4" />
                      {checking === r.id ? "Conferindo…" : "Conferir status"}
                    </Button>
                  )}
                  {open && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => {
                        setSettleMethod(
                          defaultManualSettleMethod(r.charge_method, r.payment_method),
                        );
                        setSettleTarget(r);
                      }}
                    >
                      <Check className="mr-1.5 h-4 w-4" /> Baixa manual
                    </Button>
                  )}
                  {open && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="min-h-11 text-red-600"
                      onClick={() => setCancelTarget(r)}
                    >
                      <Ban className="mr-1.5 h-4 w-4" /> Cancelar
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>Nova cobrança</DialogTitle>
            <DialogDescription>
              Nasce como conta a receber rastreável; depois você escolhe Pix direto, SumUp ou
              Stripe.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Valor (R$)</Label>
              <Input
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="Ex.: 150,00"
                className="min-h-11"
              />
            </div>
            <div>
              <Label>Descrição</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Ex.: Criação de site — entrada"
                className="min-h-11"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Cliente (opcional)</Label>
                <Input
                  value={form.clientName}
                  onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                  className="min-h-11"
                />
              </div>
              <div>
                <Label>WhatsApp (opcional)</Label>
                <Input
                  inputMode="tel"
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  className="min-h-11"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" className="min-h-11" onClick={() => setNewOpen(false)}>
              Voltar
            </Button>
            <Button className="min-h-11" disabled={creating} onClick={() => void createAvulsa()}>
              {creating ? "Criando…" : "Criar e cobrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(qrRow)} onOpenChange={(open) => !open && setQrRow(null)}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>QR Code Pix</DialogTitle>
            <DialogDescription>
              {qrRow ? `${brl(qrRow.amount)} · ${qrRow.clients?.name ?? ""}` : ""}
            </DialogDescription>
          </DialogHeader>
          {qrRow?.charge_pix_code && (
            <div className="space-y-3">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="QR Code Pix para pagamento"
                  className="mx-auto h-56 w-56 rounded-xl bg-white p-2"
                />
              )}
              <textarea
                readOnly
                value={qrRow.charge_pix_code}
                aria-label="Pix copia e cola"
                rows={3}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full rounded-md border bg-transparent p-3 text-xs break-all"
              />
              <Button
                className="min-h-11 w-full"
                onClick={() => void copyText(qrRow.charge_pix_code!, "Pix copia-e-cola")}
              >
                <Copy className="mr-2 h-4 w-4" /> Copiar Pix copia-e-cola
              </Button>
              <p className="text-xs text-muted-foreground">
                Aguardando o pagamento: a baixa acontece sozinha quando o Pix confirmar.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => !open && !busyAction && setCancelTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar cobrança?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelTarget
                ? `${brl(cancelTarget.amount)}${cancelTarget.clients?.name ? ` · ${cancelTarget.clients.name}` : ""}${cancelTarget.notes ? ` · ${cancelTarget.notes}` : ""}. A cobrança sai dos pendentes e tentamos desativar o link/QR no provedor.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={busyAction}>
              Voltar
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-red-600 hover:bg-red-700"
              disabled={busyAction}
              onClick={(e) => {
                e.preventDefault();
                if (cancelTarget) void doCancelCharge(cancelTarget);
              }}
            >
              {busyAction ? "Cancelando…" : "Cancelar cobrança"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(settleTarget)}
        onOpenChange={(open) => !open && !busyAction && setSettleTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar recebimento?</AlertDialogTitle>
            <AlertDialogDescription>
              {settleTarget
                ? `${brl(settleTarget.amount)}${settleTarget.clients?.name ? ` · ${settleTarget.clients.name}` : ""}. A baixa entra no caixa agora.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <SettleMethodPicker
            value={settleMethod}
            onChange={setSettleMethod}
            disabled={busyAction}
          />
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={busyAction}>
              Voltar
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={busyAction}
              onClick={(e) => {
                e.preventDefault();
                if (settleTarget) void doManualSettle(settleTarget);
              }}
            >
              {busyAction ? "Baixando…" : "Confirmar e baixar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ChargeFlowDialogs target={chargeTarget} onClose={() => setChargeTarget(null)} />
    </div>
  );
}
