import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { autoCloseMissingDays } from "@/lib/auto-close-cash";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { brl, fmtDate, fmtDateTime } from "@/lib/format";
import { generateClosureReceiptPDF } from "@/lib/pdf";
import { useCompanyInfo } from "@/hooks/useCompanyInfo";
import {
  Printer,
  Download,
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  MinusCircle,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import type { Json, Tables } from "@/integrations/supabase/types";
import { errorMessage, isRecord } from "@/lib/utils";

type ClosureByMethod = {
  cash?: number;
  pix?: number;
  debit?: number;
  credit?: number;
  other?: number;
};

type ClosureRow = Omit<Tables<"cash_closures">, "by_method"> & {
  by_method: ClosureByMethod;
};

/** Narrows the Json `by_method` column to numeric payment totals. */
function parseByMethod(value: Json): ClosureByMethod {
  if (!isRecord(value)) return {};
  const num = (v: unknown): number | undefined => {
    if (typeof v !== "number" && typeof v !== "string") return undefined;
    const n = Number(v);
    return Number.isNaN(n) ? undefined : n;
  };
  return {
    cash: num(value.cash),
    pix: num(value.pix),
    debit: num(value.debit),
    credit: num(value.credit),
    other: num(value.other),
  };
}

export const Route = createFileRoute("/_authenticated/closures")({ component: ClosuresPage });

function ClosuresPage() {
  const qc = useQueryClient();
  const ran = useRef(false);
  const companyInfo = useCompanyInfo();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["cash_closures"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_closures")
        .select("*")
        .order("closure_date", { ascending: false })
        .order("closed_at", { ascending: false })
        .limit(120);
      if (error) throw error;
      return (data ?? []).map((c): ClosureRow => ({ ...c, by_method: parseByMethod(c.by_method) }));
    },
  });

  // Ao abrir a tela, garante que todos os dias anteriores estejam fechados.
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    autoCloseMissingDays()
      .then((n) => {
        if (n > 0) {
          toast.success(
            `${n} fechamento${n > 1 ? "s" : ""} automático${n > 1 ? "s" : ""} gerado${n > 1 ? "s" : ""}.`,
          );
          qc.invalidateQueries({ queryKey: ["cash_closures"] });
        }
      })
      .catch((err) => {
        console.error("[auto-close]", err);
        toast.error(
          "Não consegui fechar os dias anteriores automaticamente. Nenhum fechamento foi gravado com dado parcial.",
        );
      });
  }, [qc]);

  async function downloadPdf(c: ClosureRow) {
    try {
      setDownloadingId(c.id || c.closure_date);
      await generateClosureReceiptPDF({
        company: {
          name: companyInfo.name,
          whatsapp: companyInfo.whatsappDigits,
          address: companyInfo.address,
          document: "58.294.735/0001-55",
          logo_url: "/brand/decode-logo.png",
        },
        closure: c,
      });
      toast.success("Comprovante PDF baixado com sucesso!");
    } catch (err: unknown) {
      console.error("[downloadPdf] error", err);
      toast.error(errorMessage(err) || "Erro ao gerar PDF.");
    } finally {
      setDownloadingId(null);
    }
  }

  function printOne(c: ClosureRow) {
    const m = c.by_method || {};
    const escapeHtml = (value: unknown) =>
      String(value ?? "").replace(/[&<>"']/g, (character) => {
        const entities: Record<string, string> = {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        };
        return entities[character] ?? character;
      });
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Fechamento ${escapeHtml(fmtDate(c.closure_date))}</title>
    <style>body{font-family:system-ui,-apple-system,Arial;padding:24px;max-width:480px;margin:0 auto;color:#0f172a}
    h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;margin:16px 0 6px;text-transform:uppercase;letter-spacing:.08em;color:#475569}
    table{width:100%;border-collapse:collapse;font-size:13px}td{padding:6px 0;border-bottom:1px dashed #cbd5e1}
    .right{text-align:right;font-variant-numeric:tabular-nums}
    .total{font-weight:800;border-top:2px solid #0f172a;padding-top:8px}
    .diff-ok{color:#059669;font-weight:800}.diff-bad{color:#b45309;font-weight:800}
    .muted{color:#64748b;font-size:11px}@media print{button{display:none}}
    </style></head><body>
    <h1>Fechamento de Caixa</h1>
    <p class="muted">${fmtDate(c.closure_date)} · ${fmtDateTime(c.closed_at)} · Operador: ${escapeHtml(c.operator || "—")}</p>
    <h2>Resumo</h2>
    <table>
      <tr><td>Troco inicial</td><td class="right">${brl(c.initial_amount)}</td></tr>
      <tr><td>Total de entradas</td><td class="right">${brl(c.total_in)}</td></tr>
      <tr><td>Total de saídas</td><td class="right">${brl(c.total_out)}</td></tr>
      <tr><td>Lançamentos</td><td class="right">${c.entries_count}</td></tr>
    </table>
    <h2>Por forma de pagamento</h2>
    <table>
      <tr><td>Dinheiro</td><td class="right">${brl(m.cash || 0)}</td></tr>
      <tr><td>PIX</td><td class="right">${brl(m.pix || 0)}</td></tr>
      <tr><td>Débito</td><td class="right">${brl(m.debit || 0)}</td></tr>
      <tr><td>Crédito</td><td class="right">${brl(m.credit || 0)}</td></tr>
      ${m.other ? `<tr><td>Outros</td><td class="right">${brl(m.other)}</td></tr>` : ""}
    </table>
    <h2>Conferência do dinheiro</h2>
    <table>
      <tr><td>Esperado em dinheiro</td><td class="right">${brl(c.expected_cash)}</td></tr>
      <tr><td>Contado na gaveta</td><td class="right">${c.counted_cash == null ? "não contado" : brl(c.counted_cash)}</td></tr>
      <tr class="total"><td>Diferença</td><td class="right ${c.difference != null && Math.abs(c.difference) < 0.01 ? "diff-ok" : "diff-bad"}">${c.difference == null ? "não apurada" : brl(c.difference)}</td></tr>
    </table>
    ${c.notes ? `<h2>Observações</h2><p>${escapeHtml(c.notes)}</p>` : ""}
    <p style="margin-top:32px"><button onclick="window.print()">Imprimir</button></p>
    <script>setTimeout(()=>window.print(),300)</script>
    </body></html>`;
    const w = window.open("", "_blank", "width=520,height=720");
    if (!w) {
      downloadPdf(c);
      return;
    }
    w.document.write(html);
    w.document.close();
  }

  // Só mantém 1 registro por dia na visualização (o mais recente/manual). Isto
  // deixa o histórico sequencial e limpo mesmo quando o operador refaz um fechamento.
  const byDay = new Map<string, ClosureRow>();
  (data ?? []).forEach((c) => {
    const key = c.closure_date;
    const existing = byDay.get(key);
    if (!existing) {
      byDay.set(key, c);
      return;
    }
    // Prefere manual sobre automático; senão o mais recente.
    const existingAuto = existing.operator === "Automático";
    const currentAuto = c.operator === "Automático";
    if (existingAuto && !currentAuto) byDay.set(key, c);
    else if (existingAuto === currentAuto) {
      const a = new Date(existing.closed_at).getTime();
      const b = new Date(c.closed_at).getTime();
      if (b > a) byDay.set(key, c);
    }
  });
  const sorted = Array.from(byDay.values()).sort((a, b) =>
    b.closure_date.localeCompare(a.closure_date),
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-primary">Fechamentos de Caixa</h1>
        <p className="text-sm text-muted-foreground">
          Histórico sequencial dos fechamentos do PDV. Dias esquecidos são fechados automaticamente
          ao abrir esta tela.
        </p>
      </div>

      {!sorted.length && (
        <Card className="p-12 text-center text-muted-foreground">
          <Wallet className="mx-auto w-10 h-10 text-slate-300 mb-2" />
          Nenhum fechamento salvo ainda. Abra e feche o caixa no PDV para gerar o primeiro.
        </Card>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {sorted.map((c) => {
          const m = c.by_method || {};
          const notCounted = c.difference == null;
          const ok = !notCounted && Math.abs(Number(c.difference)) < 0.01;
          const isAuto = c.operator === "Automático";
          const isEmpty = Number(c.total_in || 0) === 0 && Number(c.total_out || 0) === 0;
          return (
            <Card key={c.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-lg">{fmtDate(c.closure_date)}</p>
                  <p className="text-xs text-muted-foreground">
                    {fmtDateTime(c.closed_at)} · {c.operator || "—"}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {isAuto && (
                    <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">
                      <Sparkles className="w-3 h-3 mr-1" />
                      Automático
                    </Badge>
                  )}
                  {notCounted ? (
                    <Badge
                      variant="outline"
                      className="border-slate-200 bg-slate-50 text-slate-600"
                    >
                      <MinusCircle className="w-3 h-3 mr-1" />
                      Gaveta não contada
                    </Badge>
                  ) : isEmpty ? (
                    <Badge
                      variant="outline"
                      className="border-slate-200 bg-slate-50 text-slate-600"
                    >
                      <MinusCircle className="w-3 h-3 mr-1" />
                      Sem movimento
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className={
                        ok
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }
                    >
                      {ok ? (
                        <>
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          Bate
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3 h-3 mr-1" />
                          Diferença
                        </>
                      )}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-emerald-50 p-2">
                  <div className="flex items-center gap-1 text-emerald-700">
                    <ArrowDownCircle className="w-3 h-3" />
                    Entradas
                  </div>
                  <p className="font-bold font-mono">{brl(c.total_in)}</p>
                </div>
                <div className="rounded-lg bg-red-50 p-2">
                  <div className="flex items-center gap-1 text-red-700">
                    <ArrowUpCircle className="w-3 h-3" />
                    Saídas
                  </div>
                  <p className="font-bold font-mono">{brl(c.total_out)}</p>
                </div>
              </div>

              <div className="space-y-1 text-xs border-t pt-2">
                <Row label="Dinheiro" value={m.cash || 0} />
                <Row label="PIX" value={m.pix || 0} />
                <Row label="Débito" value={m.debit || 0} />
                <Row label="Crédito" value={m.credit || 0} />
                {m.other ? <Row label="Outros" value={m.other} /> : null}
              </div>

              <div className="border-t pt-2 space-y-1 text-xs">
                <Row label="Esperado em dinheiro" value={c.expected_cash} muted />
                <Row label="Contado" value={c.counted_cash} muted />
                <div className="flex justify-between font-bold pt-1">
                  <span>Diferença</span>
                  <span
                    className={
                      notCounted
                        ? "text-muted-foreground"
                        : ok
                          ? "text-emerald-700"
                          : "text-amber-700"
                    }
                  >
                    {c.difference == null ? "não apurada" : brl(c.difference)}
                  </span>
                </div>
              </div>

              {c.notes && (
                <p className="text-xs text-muted-foreground italic border-l-2 border-slate-200 pl-2">
                  {c.notes}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full text-xs"
                  onClick={() => printOne(c)}
                >
                  <Printer className="w-3.5 h-3.5 mr-1" />
                  Imprimir
                </Button>
                <Button
                  size="sm"
                  className="w-full text-xs bg-slate-900 text-white hover:bg-slate-800"
                  disabled={downloadingId === (c.id || c.closure_date)}
                  onClick={() => downloadPdf(c)}
                >
                  {downloadingId === (c.id || c.closure_date) ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5 mr-1" />
                  )}
                  Baixar PDF
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: number | null;
  muted?: boolean;
}) {
  return (
    <div className={`flex justify-between ${muted ? "text-muted-foreground" : ""}`}>
      <span>{label}</span>
      <span className="font-mono">{value == null ? "não contado" : brl(Number(value))}</span>
    </div>
  );
}
