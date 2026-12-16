import { Link, useRouterState } from "@tanstack/react-router";
import { LayoutGrid, ShoppingCart, TrendingUp, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

const AREAS = [
  { to: "/pdv", label: "PDV", icon: ShoppingCart },
  { to: "/cash", label: "Caixa", icon: Wallet },
  { to: "/vendas", label: "Vendas", icon: TrendingUp },
  { to: "/catalog-admin", label: "Catálogo", icon: LayoutGrid },
] as const;

/** Navegação das 4 áreas do PDV + financeiro, adaptada às rotas existentes. */
export function FinanceAreaTabs() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <nav
      aria-label="Áreas do PDV e financeiro"
      className="mb-4 grid grid-cols-4 gap-1 rounded-2xl border border-slate-200 bg-white p-1 shadow-sm"
    >
      {AREAS.map((area) => {
        const Icon = area.icon;
        const active = pathname === area.to;
        return (
          <Link
            key={area.to}
            to={area.to}
            className={cn(
              "flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-sm font-bold transition-colors",
              active
                ? "bg-[#080c16] text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-[#080c16]",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{area.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
