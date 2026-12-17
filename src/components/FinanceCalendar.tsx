import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { brl, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export type FinanceCalendarItem = {
  id: string;
  kind: "pagar" | "receber";
  title: string;
  amount: number;
  dueDate: string | null;
  status: string;
  onSettle: () => void;
  busy?: boolean;
};

const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export function FinanceCalendar({ items }: { items: FinanceCalendarItem[] }) {
  const today = new Date().toLocaleDateString("en-CA");
  const [cursor, setCursor] = useState(() => today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [year, month] = cursor.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = [
    ...Array.from({ length: first.getDay() }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const byDay = useMemo(() => {
    const map = new Map<string, FinanceCalendarItem[]>();
    items.forEach((item) => {
      if (!item.dueDate) return;
      const day = item.dueDate.slice(0, 10);
      map.set(day, [...(map.get(day) ?? []), item]);
    });
    return map;
  }, [items]);
  const selectedItems = byDay.get(selected) ?? [];
  const label = first.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  function shift(delta: number) {
    const next = new Date(year, month - 1 + delta, 1);
    setCursor(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
  }

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Calendário financeiro</h2>
          <p className="text-xs text-muted-foreground">
            Contas a pagar e receber por vencimento. Toque no dia para pagar ou dar baixa.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" aria-label="Mês anterior" onClick={() => shift(-1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-32 text-center text-sm font-bold capitalize">{label}</span>
          <Button size="icon" variant="ghost" aria-label="Próximo mês" onClick={() => shift(1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase text-muted-foreground">
        {WEEK.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (!day) return <span key={`empty-${i}`} />;
          const iso = `${cursor}-${String(day).padStart(2, "0")}`;
          const dayItems = byDay.get(iso) ?? [];
          const open = dayItems.filter((x) => x.status === "pendente");
          return (
            <button
              key={iso}
              type="button"
              onClick={() => setSelected(iso)}
              aria-label={`${fmtDate(iso)}${open.length ? `, ${open.length} conta(s) em aberto` : ""}`}
              className={cn(
                "min-h-12 rounded-xl border p-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                selected === iso
                  ? "border-primary bg-primary/10"
                  : "border-border hover:bg-muted/50",
                iso === today && "ring-1 ring-[#22d3ee]",
              )}
            >
              <span className="text-xs font-bold">{day}</span>
              {open.length > 0 && (
                <span className="mt-1 flex gap-1">
                  {open.some((x) => x.kind === "pagar") && (
                    <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden />
                  )}
                  {open.some((x) => x.kind === "receber") && (
                    <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-4 space-y-2">
        <p className="text-sm font-bold">{fmtDate(selected)}</p>
        {selectedItems.length ? (
          selectedItems.map((item) => (
            <div
              key={`${item.kind}-${item.id}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">
                  {item.title} · {brl(item.amount)}
                </p>
                <Badge variant="outline" className="mt-1 text-[10px]">
                  {item.kind === "pagar" ? "A pagar" : "A receber"} · {item.status}
                </Badge>
              </div>
              {item.status === "pendente" && (
                <Button size="sm" disabled={item.busy} onClick={item.onSettle}>
                  {item.kind === "pagar" ? "Pagar" : "Baixar"}
                </Button>
              )}
            </div>
          ))
        ) : (
          <p className="py-3 text-center text-sm text-muted-foreground">Nenhuma conta neste dia.</p>
        )}
      </div>
    </Card>
  );
}
