import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Ban, FileText, Loader2, ReceiptText, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import { FinanceAreaTabs } from "@/components/finance/AreaTabs";
import { ReceiptDialog } from "@/components/finance/ReceiptDialog";
import { useCompanyInfo } from "@/hooks/useCompanyInfo";
import {
  money,
  monthKeyOf,
  paymentMethodTotals,
  receiptText,
  salesStats,
  shiftMonth,
  spToday,
  topProducts,
  visibleEntries,
} from "@/lib/finance";
import { brl, fmtDate, PAYMENT_STATUS_LABEL, PRODUCTION_STATUS_LABEL } from "@/lib/format";
import { cn, errorMessage } from "@/lib/utils";
import { useActionGuard } from "@/lib/use-action-guard";

export const Route = createFileRoute("/_authenticated/vendas")({ component: VendasPage });

function VendasPage() {
  const qc = useQueryClient();
  const companyInfo = useCompanyInfo();
  const today = spToday();
  const [month, setMonth] = useState(monthKeyOf(today));
  const [search, setSearch] = useState("");
  const [receipt, setReceipt] = useState<{
    title: string;
    text: string;
    whatsapp?: string | null;
  } | null>(null);
  const [cancellingId, setCancellingId] = useState("");
  const [cancelTarget, setCancelTarget] = useState<{
    id: string;
    number: number;
    total: number;
    production_status: string;
  } | null>(null);
  const { run: runGuarded } = useActionGuard();

  const {
    data: orders = [],
    isLoading,
    error: ordersError,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: ["vendas_orders", month],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, clients(name, whatsapp)")
        .gte("created_at", `${month}-01T00:00:00-03:00`)
        .lt("created_at", `${shiftMonth(month, 1)}-01T00:00:00-03:00`)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const orderIds = useMemo(() => orders.map((order) => order.id), [orders]);
  const { data: items = [] } = useQuery({
    queryKey: ["vendas_items", month, orderIds.join(",")],
    enabled: orderIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("order_items")
        .select("id, order_id, description, quantity, unit_price, subtotal, service_id")
        .in("order_id", orderIds)
        .limit(3000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: monthEntries = [] } = useQuery({
    queryKey: ["vendas_cash_entries", month],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_entries")
        .select("*")
        .gte("entry_date", `${month}-01`)
        .lt("entry_date", `${shiftMonth(month, 1)}-01`)
        .limit(3000);
      if (error) throw error;
      return visibleEntries(data ?? []);
    },
  });

  const { data: todayEntries = [] } = useQuery({
    queryKey: ["vendas_today_entries", today],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_entries")
        .select("*")
        .eq("entry_date", today)
        .limit(1000);
      if (error) throw error;
      return visibleEntries(data ?? []);
    },
  });

  const { data: todayClosure } = useQuery({
    queryKey: ["vendas_today_closure", today],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_closures")
        .select("*")
        .eq("closure_date", today)
        .order("closed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: receivables = [] } = useQuery({
    queryKey: ["vendas_receivables"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("receivables")
        .select("*, clients(name, whatsapp)")
        .neq("status", "pago")
        .neq("status", "cancelado")
        .order("due_date", { ascending: true })
        .limit(1000);
      if (error) throw error;
      return (data ?? []).filter((row) => money(row.amount) > 0);
    },
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ["vendas_quotes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quotes")
        .select(
          "id, number, total, discount, status, validity_date, created_at, clients(name, whatsapp)",
        )
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });

  const stats = useMemo(() => salesStats(orders), [orders]);
  const validOrderIds = useMemo(
    () =>
      new Set(orders.filter((order) => order.production_status !== "cancelado").map((o) => o.id)),
    [orders],
  );
  const bestSellers = useMemo(
    () =>
      topProducts(
        items.filter((item) => validOrderIds.has(item.order_id)),
        10,
      ),
    [items, validOrderIds],
  );
  const byMethod = useMemo(() => paymentMethodTotals(monthEntries), [monthEntries]);
  const todayIn = todayEntries
    .filter((entry) => entry.type === "entrada")
    .reduce((acc, entry) => acc + money(entry.amount), 0);
  const todayOut = todayEntries
    .filter((entry) => entry.type === "saida")
    .reduce((acc, entry) => acc + money(entry.amount), 0);
  const todayByMethod = useMemo(() => paymentMethodTotals(todayEntries), [todayEntries]);

  const fiadoByClient = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        whatsapp: string | null;
        total: number;
        count: number;
        nextDue: string | null;
      }
    >();
    for (const row of receivables) {
      const key = row.client_id;
      const current = map.get(key) ?? {
        name: row.clients?.name ?? "Cliente",
        whatsapp: row.clients?.whatsapp ?? null,
        total: 0,
        count: 0,
        nextDue: null,
      };
      current.total = money(current.total + money(row.amount));
      current.count += 1;
      if (row.due_date && (!current.nextDue || row.due_date < current.nextDue)) {
        current.nextDue = row.due_date;
      }
      map.set(key, current);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [receivables]);

  const visibleOrders = orders.filter((order) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      String(order.number).includes(term) ||
      (order.title ?? "").toLowerCase().includes(term) ||
      (order.clients?.name ?? "").toLowerCase().includes(term) ||
      items.some(
        (item) => item.order_id === order.id && item.description.toLowerCase().includes(term),
      )
    );
  });

  function showReceipt(order: (typeof orders)[number]) {
    const orderItems = items.filter((item) => item.order_id === order.id);
    const subtotal = orderItems.reduce((acc, item) => acc + money(item.subtotal), 0);
    const discount = Math.max(0, money(subtotal - money(order.total)));
    const receivable = receivables.find((row) => row.order_id === order.id);
    setReceipt({
      title: `Recibo de venda nº ${order.number}`,
      text: receiptText({
        number: order.number,
        date: order.performed_on ?? String(order.created_at).slice(0, 10),
        items: orderItems.length
          ? orderItems.map((item) => ({
              name: item.description,
              quantity: Number(item.quantity) || 1,
              unitPrice: money(item.unit_price),
            }))
          : [{ name: order.title ?? "Venda", quantity: 1, unitPrice: money(order.total) }],
        subtotal: subtotal || money(order.total),
        discount,
        total: money(order.total),
        payments: [
          {
            method: order.payment_method ?? "Não informado",
            amount: money(order.paid) || money(order.total),
          },
        ],
        clientName: order.clients?.name?.startsWith("Consumidor final")
          ? undefined
          : (order.clients?.name ?? undefined),
        clientWhatsapp: order.clients?.whatsapp ?? undefined,
        fiadoDueDate: receivable?.due_date ?? null,
        companyName: companyInfo.name,
      }),
      whatsapp: order.clients?.whatsapp,
    });
  }

  async function cancelSale(order: (typeof orders)[number]) {
    try {
      const started = await runGuarded(`cancel-sale:${order.id}`, () =>
        withCancelTimeout(cancelSaleInner(order)),
      );
      if (!started) {
        toast.warning(`O cancelamento da venda nº ${order.number} já está em andamento. Aguarde.`);
      }
    } catch (err) {
      // Timeout (ou erro fora do fluxo interno): sempre visível.
      toast.error(errorMessage(err) || "Não consegui cancelar a venda.");
      qc.invalidateQueries({ queryKey: ["vendas_orders"] });
    }
  }

  // Timeout visível: se o banco não responder, a tela não fica presa em
  // "Cancelando…" para sempre. A operação pode ter concluído no servidor,
  // por isso a mensagem manda conferir antes de tentar de novo.
  async function withCancelTimeout(work: Promise<unknown>): Promise<void> {
    let timer: number | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = window.setTimeout(
        () =>
          reject(
            new Error(
              "O cancelamento demorou demais e pode ter concluído no servidor. Confira a venda antes de tentar de novo.",
            ),
          ),
        25_000,
      );
    });
    try {
      await Promise.race([work, timeout]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function cancelSaleInner(order: (typeof orders)[number]) {
    if (order.production_status === "cancelado") {
      return toast.error("Esta venda já está cancelada.");
    }
    setCancellingId(order.id);
    // Sucesso só é anunciado se TODAS as etapas confirmarem no banco.
    // Falha parcial vira erro visível dizendo o que ficou pendente.
    const failures: string[] = [];
    try {
      // 1) Cancela o pedido primeiro, confirmando a linha retornada. Se já
      //    estiver cancelado ou sem permissão, nada mais é mexido.
      const { data: updatedOrders, error: orderError } = await supabase
        .from("orders")
        .update({
          production_status: "cancelado",
          paid: 0,
          payment_status: "nao_pago",
        })
        .eq("id", order.id)
        .neq("production_status", "cancelado")
        .select("id, production_status");
      if (orderError) throw orderError;
      if (!updatedOrders?.length || updatedOrders[0].production_status !== "cancelado") {
        throw new Error("a venda não foi cancelada no banco (já cancelada ou sem permissão)");
      }

      // 2) Tira os lançamentos do caixa, confirmando as linhas apagadas:
      // lista antes, delete com .select de volta e compara os ids.
      const { data: cashRows, error: cashListError } = await supabase
        .from("cash_entries")
        .select("id")
        .eq("order_id", order.id);
      if (cashListError) {
        failures.push(`lançamentos do caixa não conferidos: ${cashListError.message}`);
      } else if (cashRows?.length) {
        const { data: deletedRows, error: cashError } = await supabase
          .from("cash_entries")
          .delete()
          .eq("order_id", order.id)
          .select("id");
        if (cashError) {
          failures.push(`lançamentos do caixa não saíram: ${cashError.message}`);
        } else if ((deletedRows?.length ?? 0) !== cashRows.length) {
          failures.push(
            `caixa: ${deletedRows?.length ?? 0} de ${cashRows.length} lançamento(s) removido(s) — confira o restante`,
          );
        }
      }

      // 3) Cancela o recebível/fiado (inclusive se já estava pago: o caixa
      //    foi estornado acima). O trigger pode já ter cancelado; confirma.
      const { error: receivableError } = await supabase
        .from("receivables")
        .update({ status: "cancelado" })
        .eq("order_id", order.id)
        .neq("status", "cancelado");
      if (receivableError) {
        failures.push(`fiado não foi cancelado: ${receivableError.message}`);
      } else {
        const { data: openReceivables, error: checkError } = await supabase
          .from("receivables")
          .select("id, status")
          .eq("order_id", order.id)
          .neq("status", "cancelado");
        if (checkError) {
          failures.push(`não consegui confirmar o cancelamento do fiado: ${checkError.message}`);
        } else if (openReceivables?.length) {
          failures.push("ainda existe cobrança em aberto desta venda");
        }
      }

      // 4) Devolve estoque dos itens com controle, conferindo cada gravação.
      const builder = supabase as unknown as {
        from: (table: string) => {
          select: (columns: string) => {
            eq: (
              column: string,
              value: string,
            ) => {
              maybeSingle: () => Promise<{
                data: { id: string; current_quantity: number } | null;
                error: { message: string } | null;
              }>;
            };
          };
          update: (values: Record<string, unknown>) => {
            eq: (
              column: string,
              value: string,
            ) => {
              select: (columns: string) => PromiseLike<{
                data: { id: string }[] | null;
                error: { message: string } | null;
              }>;
            };
          };
          insert: (values: Record<string, unknown>) => {
            select: (columns: string) => PromiseLike<{
              data: { id: string }[] | null;
              error: { message: string } | null;
            }>;
          };
        };
      };
      for (const item of items.filter((row) => row.order_id === order.id)) {
        if (!item.service_id) continue;
        const { data: stock, error: stockError } = await builder
          .from("inventory_items")
          .select("id, current_quantity")
          .eq("service_id", item.service_id)
          .maybeSingle();
        if (stockError) {
          failures.push(`estoque de "${item.description}" não conferido: ${stockError.message}`);
          continue;
        }
        if (!stock) continue;
        const nextQuantity = Number(stock.current_quantity) + Number(item.quantity);
        const { data: updatedStock, error: updateError } = await builder
          .from("inventory_items")
          .update({ current_quantity: nextQuantity })
          .eq("id", stock.id)
          .select("id");
        if (updateError || !updatedStock?.length) {
          failures.push(
            `estoque de "${item.description}" não voltou: ${updateError?.message ?? "nenhuma linha confirmada"}`,
          );
          continue;
        }
        const { data: movementRows, error: movementError } = await builder
          .from("inventory_movements")
          .insert({
            inventory_item_id: stock.id,
            type: "entrada",
            quantity: Number(item.quantity),
            previous_quantity: Number(stock.current_quantity),
            new_quantity: nextQuantity,
            reason: `Cancelamento da venda nº ${order.number}`,
          })
          .select("id");
        if (movementError || !movementRows?.length) {
          failures.push(
            `movimentação de estoque de "${item.description}" não registrada: ${movementError?.message ?? "nenhuma linha confirmada"}`,
          );
        }
      }

      if (failures.length) {
        toast.error(
          `Venda nº ${order.number} cancelada, mas ficou pendente: ${failures.join("; ")}. Confira antes de considerar estornado.`,
        );
      } else {
        toast.success("Venda cancelada e valores estornados.");
      }
    } catch (err) {
      toast.error(errorMessage(err) || "Não consegui cancelar a venda.");
    } finally {
      setCancellingId("");
      qc.invalidateQueries({ queryKey: ["vendas_orders"] });
      qc.invalidateQueries({ queryKey: ["vendas_receivables"] });
      qc.invalidateQueries({ queryKey: ["vendas_cash_entries"] });
      qc.invalidateQueries({ queryKey: ["cash_entries_all"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["receivables"] });
      qc.invalidateQueries({ queryKey: ["pdv_open_orders"] });
      qc.invalidateQueries({ queryKey: ["cash_receivables"] });
    }
  }

  return (
    <div className="space-y-4">
      <FinanceAreaTabs />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-foreground">Vendas</h2>
          <p className="text-xs text-muted-foreground">Relatórios, histórico, fiado e orçamentos</p>
        </div>
        <Input
          type="month"
          value={month}
          onChange={(event) => event.target.value && setMonth(event.target.value)}
          className="min-h-11 w-full min-w-0 bg-card text-foreground sm:w-44"
          aria-label="Mês das vendas"
        />
      </div>

      {!!ordersError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm font-bold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
        >
          <span>
            Não consegui carregar as vendas deste mês. Isso não quer dizer que não houve vendas.
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0 rounded-xl font-black"
            onClick={() => void refetchOrders()}
          >
            Tentar de novo
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="bg-[#080c16] p-4 text-white">
          <p className="text-[10px] font-black uppercase tracking-widest text-white/50">
            Total vendido
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl">
            {brl(stats.total)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Vendas
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl">
            {stats.count}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Ticket médio
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl">
            {brl(stats.ticketMedio)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Recebido
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl text-emerald-700 dark:text-emerald-400">
            {brl(stats.received)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Em aberto
          </p>
          <p className="mt-1 text-xl font-black tabular-nums break-words sm:text-2xl text-amber-800 dark:text-amber-300">
            {brl(stats.open)}
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4">
          <h3 className="mb-3 text-base font-black text-foreground">Mais vendidos</h3>
          {bestSellers.length ? (
            bestSellers.map((row, index) => (
              <div key={row.key} className="flex items-center justify-between py-1.5 text-sm">
                <span className="min-w-0 truncate">
                  <strong className="mr-2 text-muted-foreground">{index + 1}.</strong>
                  {row.name}
                </span>
                <span className="shrink-0 tabular-nums">
                  {row.units} un. · <strong>{brl(row.revenue)}</strong>
                </span>
              </div>
            ))
          ) : (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Sem itens vendidos neste mês.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 text-base font-black text-foreground">Formas de pagamento</h3>
          {byMethod.length ? (
            byMethod.map((row) => (
              <div key={row.method} className="flex items-center justify-between py-1.5 text-sm">
                <span>{row.method}</span>
                <span className="tabular-nums">
                  {row.count}x · <strong>{brl(row.total)}</strong>
                </span>
              </div>
            ))
          ) : (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Sem entradas neste mês.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 text-base font-black text-foreground">Fechamento do dia</h3>
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Entradas hoje</dt>
              <dd className="font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                {brl(todayIn)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Saídas hoje</dt>
              <dd className="font-black tabular-nums text-rose-700 dark:text-rose-400">
                {brl(todayOut)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Saldo do dia</dt>
              <dd className="font-black tabular-nums">{brl(todayIn - todayOut)}</dd>
            </div>
            {todayByMethod.map((row) => (
              <div key={row.method} className="flex justify-between text-muted-foreground">
                <dt>{row.method}</dt>
                <dd className="tabular-nums">{brl(row.total)}</dd>
              </div>
            ))}
          </dl>
          {todayClosure ? (
            <p className="mt-3 rounded-xl bg-emerald-50 p-2.5 text-xs font-bold text-emerald-700">
              Caixa de hoje fechado ·{" "}
              {todayClosure.difference == null
                ? "gaveta não contada"
                : `diferença ${brl(todayClosure.difference)}`}
            </p>
          ) : (
            <p className="mt-3 rounded-xl bg-amber-50 p-2.5 text-xs font-bold text-amber-800">
              Caixa de hoje ainda não fechado.{" "}
              <Link to="/pdv" className="underline">
                Fechar no PDV
              </Link>
            </p>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-3 text-base font-black text-foreground">Fiado por cliente</h3>
          {fiadoByClient.length ? (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {fiadoByClient.map((row) => (
                <div
                  key={row.name + row.total}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{row.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.count} conta(s)
                      {row.nextDue ? ` · próximo vencimento ${fmtDate(row.nextDue)}` : ""}
                    </p>
                  </div>
                  <strong className="shrink-0 tabular-nums text-amber-800 dark:text-amber-300">
                    {brl(row.total)}
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Nenhum fiado em aberto.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-black text-foreground">Orçamentos recentes</h3>
            <Link to="/quotes" className="text-xs font-black text-foreground underline">
              Ver todos
            </Link>
          </div>
          {quotes.length ? (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {quotes.map((quote) => (
                <div
                  key={quote.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">
                      Nº {quote.number} · {quote.clients?.name ?? "Cliente"} · {brl(quote.total)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {quote.validity_date
                        ? `Validade até ${fmtDate(quote.validity_date)}`
                        : "Sem validade"}
                    </p>
                    <Badge variant="outline" className="mt-1 text-[10px]">
                      {quote.status}
                    </Badge>
                  </div>
                  {quote.status === "recusado" ? (
                    <span className="shrink-0 rounded-xl bg-rose-100 px-3 py-2 text-xs font-black text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                      Recusado
                    </span>
                  ) : quote.validity_date && quote.validity_date < today ? (
                    <span className="shrink-0 rounded-xl bg-amber-100 px-3 py-2 text-xs font-black text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                      Vencido
                    </span>
                  ) : (
                    <Link
                      to="/pdv"
                      search={{ orcamento: quote.id }}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-[#080c16] px-3 py-2 text-xs font-black text-white dark:bg-white dark:text-[#080c16]"
                    >
                      Converter em venda
                    </Link>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Nenhum orçamento ainda.
            </p>
          )}
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-black text-foreground">Histórico de vendas</h3>
          <div className="relative w-full min-w-0 sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar nº, cliente ou item…"
              className="min-h-11 w-full pl-9"
            />
          </div>
        </div>
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Carregando vendas…</p>
        ) : visibleOrders.length ? (
          <div className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
            {visibleOrders.map((order) => {
              const cancelled = order.production_status === "cancelado";
              const orderItems = items.filter((item) => item.order_id === order.id);
              return (
                <div
                  key={order.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3",
                    cancelled && "opacity-60",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black">
                      Nº {order.number} · {order.title ?? "Venda"} · {brl(order.total)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {order.clients?.name ?? "Cliente"} ·{" "}
                      {fmtDate(order.performed_on ?? String(order.created_at).slice(0, 10))}
                      {order.payment_method ? ` · ${order.payment_method}` : ""}
                      {orderItems.length
                        ? ` · ${orderItems.map((item) => `${item.quantity}x ${item.description}`).join(", ")}`
                        : ""}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {PAYMENT_STATUS_LABEL[order.payment_status] ?? order.payment_status}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {PRODUCTION_STATUS_LABEL[order.production_status] ??
                          order.production_status}
                      </Badge>
                      {money(order.total) - money(order.paid) > 0 && !cancelled && (
                        <Badge
                          variant="outline"
                          className="border-amber-200 bg-amber-50 text-[10px] text-amber-800 dark:text-amber-300"
                        >
                          Aberto {brl(money(order.total) - money(order.paid))}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => showReceipt(order)}>
                      <ReceiptText className="mr-1 h-4 w-4" /> Recibo
                    </Button>
                    {!cancelled && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cancellingId === order.id}
                        className="text-rose-700 dark:text-rose-400 hover:bg-rose-50"
                        onClick={() => setCancelTarget(order)}
                      >
                        {cancellingId === order.id ? (
                          <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                        ) : (
                          <Ban className="mr-1 h-4 w-4" />
                        )}
                        {cancellingId === order.id ? "Cancelando…" : "Cancelar"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : ordersError ? (
          <p className="py-8 text-center text-sm font-bold text-rose-700 dark:text-rose-300">
            Falha ao carregar — use “Tentar de novo” acima.
          </p>
        ) : (
          <div className="py-8 text-center">
            <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Nenhuma venda neste mês.</p>
          </div>
        )}
      </Card>

      <AlertDialog
        open={!!cancelTarget}
        onOpenChange={(open) => {
          if (!open && !cancellingId) setCancelTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Cancelar a venda nº {cancelTarget?.number} de{" "}
              {cancelTarget ? brl(cancelTarget.total) : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              O lançamento sai do caixa, o fiado é cancelado e o estoque volta. Essa ação não pode
              ser desfeita pela tela.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!cancellingId}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={!!cancellingId}
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={(event) => {
                event.preventDefault();
                const target = orders.find((order) => order.id === cancelTarget?.id);
                if (!target) return setCancelTarget(null);
                void cancelSale(target).finally(() => setCancelTarget(null));
              }}
            >
              {cancellingId ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Ban className="mr-2 h-4 w-4" />
              )}
              {cancellingId ? "Cancelando…" : "Cancelar venda"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {receipt && (
        <ReceiptDialog
          open
          title={receipt.title}
          text={receipt.text}
          whatsapp={receipt.whatsapp}
          onClose={() => setReceipt(null)}
        />
      )}
    </div>
  );
}
