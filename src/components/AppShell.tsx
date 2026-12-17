import { useState, useMemo, useEffect, useRef, useCallback, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  FileText,
  FileSignature,
  ClipboardList,
  Kanban,
  Boxes,
  ChevronDown,
  ChevronRight,
  Lock,
  LogOut,
  Menu,
  Moon,
  Sun,
  Package,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Repeat,
  Search,
  Settings,
  ShoppingCart,
  LayoutGrid,
  TrendingUp,
  Wallet,
  Activity,
  Users,
  GraduationCap,
  Beaker,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { MoreHorizontal } from "lucide-react";
import { useAuth, ROLE_LABEL, type AppRole } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { currentNavItem, isNavPathActive } from "@/lib/nav-active";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NotificationsBell } from "@/components/NotificationsBell";
import { EllaFab } from "@/components/EllaFab";
import { EllaAvatar } from "@/components/EllaAvatar";
import { hasPin, lockTab } from "@/lib/pin-lock";
import { useTheme } from "@/lib/theme";
import {
  NAV_GROUPS_STORAGE_KEY,
  isGroupOpen,
  parseClosedGroups,
  toggleClosedGroup,
} from "@/lib/nav-groups";

type NavItem = {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
  section: "Visão geral" | "Operação" | "Financeiro" | "Loja" | "Administração";
  roles?: AppRole[];
};

const NAV: NavItem[] = [
  {
    to: "/dashboard",
    label: "Dashboard",
    description: "Indicadores do negócio",
    icon: LayoutDashboard,
    section: "Visão geral",
  },
  {
    to: "/clients",
    label: "Clientes",
    description: "Cadastro e relacionamento",
    icon: Users,
    section: "Operação",
    roles: ["administrador", "atendente"],
  },
  {
    to: "/quotes",
    label: "Orçamentos",
    description: "Propostas comerciais",
    icon: FileText,
    section: "Operação",
    roles: ["administrador", "atendente"],
  },
  {
    to: "/orders",
    label: "Ordens de Serviço",
    description: "Pedidos e prazos",
    icon: ClipboardList,
    section: "Operação",
    roles: ["administrador", "atendente", "producao", "financeiro"],
  },
  {
    to: "/contracts",
    label: "Contratos",
    description: "Modelos, aprovações e serviços recorrentes",
    icon: FileSignature,
    section: "Operação",
    roles: ["administrador", "atendente", "financeiro"],
  },
  {
    to: "/production",
    label: "Produção",
    description: "Etapas e responsáveis",
    icon: Kanban,
    section: "Operação",
    roles: ["administrador", "atendente", "producao"],
  },
  {
    to: "/inventory",
    label: "Estoque",
    description: "Entradas, saidas e minimo",
    icon: Boxes,
    section: "Operação",
    roles: ["administrador", "atendente", "producao", "financeiro"],
  },
  {
    to: "/pdv",
    label: "PDV",
    description: "Ponto de venda e saldo do dia",
    icon: ShoppingCart,
    section: "Financeiro",
    roles: ["administrador", "financeiro", "vendedor"],
  },
  {
    to: "/cash",
    label: "Caixa",
    description: "Fluxo, contas e projeção",
    icon: Wallet,
    section: "Financeiro",
    roles: ["administrador", "financeiro"],
  },
  {
    to: "/vendas",
    label: "Vendas",
    description: "Relatórios, histórico e fiado",
    icon: TrendingUp,
    section: "Financeiro",
    roles: ["administrador", "financeiro", "vendedor"],
  },
  {
    to: "/catalog-admin",
    label: "Catálogo",
    description: "Produtos, preços e estoque",
    icon: LayoutGrid,
    section: "Loja",
    roles: ["administrador"],
  },
  {
    to: "/pagamentos",
    label: "Pagamentos",
    description: "Gerar e gerenciar cobranças Pix/cartão",
    icon: Wallet,
    section: "Financeiro",
    roles: ["administrador", "financeiro", "atendente"],
  },
  {
    to: "/receivables",
    label: "Contas a Receber",
    description: "Cobranças e vencimentos",
    icon: Receipt,
    section: "Financeiro",
    roles: ["administrador", "financeiro", "atendente"],
  },
  {
    to: "/subscriptions",
    label: "Assinaturas & Recorrência",
    description: "Clientes recorrentes e cobranças programadas",
    icon: Repeat,
    section: "Financeiro",
    roles: ["administrador", "financeiro", "atendente"],
  },
  {
    to: "/closures",
    label: "Fechamentos de Caixa",
    description: "Histórico de fechamentos",
    icon: Receipt,
    section: "Financeiro",
    roles: ["administrador", "financeiro"],
  },
  {
    to: "/services",
    label: "Serviços",
    description: "Catálogo e preços",
    icon: Package,
    section: "Loja",
    roles: ["administrador", "atendente"],
  },
  {
    to: "/brand",
    label: "Identidade da marca",
    description: "Nome, logotipo, cores e contato",
    icon: Palette,
    section: "Loja",
    roles: ["administrador"],
  },
  {
    to: "/settings",
    label: "Configurações",
    description: "Empresa e preferências",
    icon: Settings,
    section: "Administração",
    roles: ["administrador"],
  },
  {
    to: "/users",
    label: "Usuários",
    description: "Gerenciar cargos e acessos",
    icon: Users,
    section: "Administração",
    roles: ["administrador"],
  },
  {
    to: "/ella",
    label: "Assistente Ella",
    description: "Assistente de IA da equipe",
    icon: LayoutDashboard,
    section: "Administração",
    roles: ["administrador", "atendente", "financeiro", "producao", "vendedor"],
  },
  {
    to: "/ella-training",
    label: "Treinar Ella",
    description: "Base de conhecimento da assistente",
    icon: GraduationCap,
    section: "Administração",
    roles: ["administrador"],
  },
  {
    to: "/ella-sandbox",
    label: "Testar Ella",
    description: "Validar respostas e treinamentos",
    icon: Beaker,
    section: "Administração",
    roles: ["administrador"],
  },
  {
    to: "/ai-logs",
    label: "Logs de Automação",
    description: "Histórico de chamadas e processamento",
    icon: Activity,
    section: "Administração",
    roles: ["administrador"],
  },
];

const SECTIONS: NavItem["section"][] = [
  "Visão geral",
  "Operação",
  "Financeiro",
  "Loja",
  "Administração",
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, roles, signOut, isAdmin, loading: authLoading } = useAuth();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    const saved = localStorage.getItem("alcateia_sidebar_collapsed");
    return saved ? saved === "1" : false;
  });
  const { theme, toggle: toggleTheme } = useTheme();
  const [closedGroups, setClosedGroups] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return parseClosedGroups(localStorage.getItem(NAV_GROUPS_STORAGE_KEY));
    } catch {
      return [];
    }
  });
  const toggleGroup = useCallback((section: string) => {
    setClosedGroups((value) => {
      const next = toggleClosedGroup(value, section);
      try {
        localStorage.setItem(NAV_GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Persisting folded groups is best-effort.
      }
      return next;
    });
  }, []);
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // The mobile drawer always shows labels, even when the desktop sidebar is collapsed.
  const compact = collapsed && !open;

  const expandAndFocusSearch = useCallback(() => {
    localStorage.setItem("alcateia_sidebar_collapsed", "0");
    setCollapsed(false);
    if (window.matchMedia("(max-width: 1023px)").matches) setOpen(true);
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        expandAndFocusSearch();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [expandAndFocusSearch]);

  const items = useMemo(() => {
    if (authLoading) return NAV; // não esconde o menu enquanto o papel carrega
    return NAV.filter((item) => {
      if (!item.roles) return true;
      if (isAdmin) return true;
      return roles.some((role) => item.roles?.includes(role));
    });
  }, [authLoading, isAdmin, roles]);

  const results = search.trim()
    ? items.filter((item) =>
        `${item.label} ${item.description}`
          .toLocaleLowerCase("pt-BR")
          .includes(search.toLocaleLowerCase("pt-BR")),
      )
    : [];

  // Gaveta mobile fecha ao navegar (não fica aberta sobre a tela nova).
  useEffect(() => {
    setOpen(false);
  }, [path]);

  const title = currentTitle(path);
  const userInitial = user?.email?.charAt(0).toUpperCase() ?? "A";
  const avatarUrl = String(user?.user_metadata?.avatar_url ?? "");
  const displayName = String(
    user?.user_metadata?.full_name ??
      user?.user_metadata?.name ??
      user?.email?.split("@")[0] ??
      "Meu perfil",
  );

  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <aside
        data-ella-avoid
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col overflow-hidden border-r border-white/10 bg-[#0B1026] text-[#CBD5E1] shadow-2xl shadow-black/20 transition-[width,transform] duration-300 ease-out motion-reduce:transition-none",
          collapsed ? "w-[min(20rem,85vw)] lg:w-20" : "w-[min(20rem,85vw)] lg:w-[17.5rem]",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className={cn("flex shrink-0 flex-col py-5", compact ? "items-center px-0" : "px-3")}>
          <div
            className={cn(
              "flex w-full items-center px-3 mb-6",
              compact ? "justify-center" : "justify-between",
            )}
          >
            <div
              className={cn(
                "flex items-center transition-all duration-500",
                compact ? "justify-center" : "gap-3",
              )}
            >
              <img
                src="/brand/decode-logo.png"
                alt="Decode Analytics"
                className={cn(
                  "brand-logo shrink-0 object-contain transition-all duration-300",
                  compact ? "h-10 w-10" : "h-9 w-auto max-w-32",
                )}
              />
              {!compact && (
                <div className="flex flex-col leading-none animate-in fade-in duration-500">
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                    Decode Analytics
                  </span>
                  <span className="mt-1 text-[9px] font-medium uppercase tracking-[0.12em] text-[#94A3B8]">
                    Design & Soluções
                  </span>
                </div>
              )}
            </div>
            {!compact && (
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-lg text-[#AAB6D1] transition-colors hover:bg-white/5 hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] lg:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className={cn("relative w-full px-2", compact && "flex justify-center")}>
            <div
              className={cn(
                "group relative flex h-10 items-center rounded-lg bg-[#080C1F] transition-all focus-within:bg-[#080C1F]/80 border border-[#293451]/30",
                compact ? "w-11 justify-center px-0" : "w-full px-3",
              )}
              title={compact ? "Expandir menu para buscar" : undefined}
            >
              {compact ? (
                <button
                  type="button"
                  aria-label="Expandir menu para buscar"
                  title="Expandir menu para buscar"
                  onClick={expandAndFocusSearch}
                  className="grid h-10 w-10 place-items-center rounded-lg text-[#AAB6D1] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                >
                  <Search className="h-4 w-4" />
                </button>
              ) : (
                <Search className="h-4 w-4 shrink-0 text-[#AAB6D1]/70 transition-colors group-focus-within:text-[#22D3EE]" />
              )}
              <input
                ref={searchInputRef}
                type="search"
                aria-label="Buscar no menu"
                placeholder="Buscar no menu..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 200)}
                className={cn(
                  "ml-2 min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-[#94A3B8] focus:outline-hidden",
                  compact && "hidden",
                )}
              />
              {!compact && !search && (
                <kbd className="ml-2 shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-1 text-[9px] font-medium text-[#94A3B8]">
                  ⌘K
                </kbd>
              )}
              {searchFocused && results.length > 0 && !compact && (
                <div className="absolute top-full right-0 left-0 z-50 mt-2 max-h-60 overflow-y-auto rounded-xl border border-[#293451]/30 bg-[#080C1F] p-1 shadow-2xl backdrop-blur-xl">
                  {results.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => {
                        setSearch("");
                        setOpen(false);
                      }}
                      className="flex items-center gap-3 rounded-lg px-3 py-2 text-xs text-[#AAB6D1] hover:bg-[#0B1026] hover:text-[#F8FAFC] transition-colors"
                    >
                      <item.icon className="h-3.5 w-3.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium">{item.label}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <nav
          aria-label="Navegação principal"
          className="app-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-6 pt-3"
        >
          {SECTIONS.map((section, sectionIndex) => {
            const sectionItems = items.filter((item) => item.section === section);
            if (!sectionItems.length) return null;
            const containsActive = sectionItems.some((item) => isNavPathActive(path, item.to));
            const groupOpen = compact || isGroupOpen(closedGroups, section, containsActive);
            return (
              <div key={section} className={cn("flex flex-col", compact && "items-center")}>
                {compact && sectionIndex > 0 && (
                  <div aria-hidden="true" className="my-1 h-px w-7 bg-white/10" />
                )}
                {!compact && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(section)}
                    aria-expanded={groupOpen}
                    aria-label={`${groupOpen ? "Dobrar" : "Abrir"} grupo ${section}`}
                    className="mb-1 flex min-h-8 w-full items-center justify-between rounded-lg px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[#94A3B8] transition-colors hover:bg-white/[0.05] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                  >
                    <span>{section}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 transition-transform duration-300 motion-reduce:transition-none",
                        !groupOpen && "-rotate-90",
                      )}
                    />
                  </button>
                )}
                <div
                  className={cn(
                    "grid w-full transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                    groupOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                  )}
                >
                  <div
                    className={cn(
                      "flex min-h-0 w-full flex-col gap-1 overflow-hidden",
                      compact && "items-center",
                    )}
                    aria-hidden={!groupOpen}
                    inert={!groupOpen ? true : undefined}
                  >
                    {sectionItems.map((item) => {
                      const active = isNavPathActive(path, item.to);
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setOpen(false)}
                          title={compact ? item.label : undefined}
                          aria-label={item.label}
                          className={cn(
                            "group relative flex items-center rounded-xl transition-all duration-300",
                            active
                              ? "border border-[#22D3EE]/20 bg-[#087CF0]/15 font-semibold text-white shadow-[inset_3px_0_0_#22D3EE]"
                              : "border border-transparent text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white",
                            compact
                              ? "h-11 w-11 justify-center px-0"
                              : "min-h-11 w-full gap-3 px-3 py-2.5 justify-start",
                          )}
                        >
                          <Icon
                            className={cn(
                              "shrink-0 transition-transform duration-300",
                              active
                                ? "scale-105 text-[#22D3EE]"
                                : "text-[#AAB6D1] group-hover:text-[#F8FAFC]",
                              "h-5 w-5",
                            )}
                          />
                          {!compact && (
                            <>
                              <span className="min-w-0 flex-1 truncate text-left text-sm leading-snug">
                                {item.label}
                              </span>
                              {active && (
                                <ChevronRight className="h-4 w-4 shrink-0 text-[#22D3EE]" />
                              )}
                            </>
                          )}
                          {active && compact && (
                            <div className="absolute -right-0.5 top-1/2 -translate-y-1/2 w-1 h-3 rounded-l-full bg-[#087CF0] shadow-[0_0_8px_rgba(8,124,240,0.5)]" />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="mt-auto shrink-0 border-t border-white/10 bg-[#080C1F]/40 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() =>
              setCollapsed((value) => {
                const newValue = !value;
                localStorage.setItem("alcateia_sidebar_collapsed", newValue ? "1" : "0");
                return newValue;
              })
            }
            className={cn(
              "group hidden items-center rounded-xl text-xs text-[#CBD5E1] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] lg:flex",
              compact ? "h-11 w-11 justify-center mx-auto" : "min-h-11 w-full gap-3 px-3 py-2.5",
            )}
            aria-label={compact ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!collapsed}
            title={compact ? "Expandir menu" : undefined}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-left">Recolher menu</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            role="switch"
            aria-checked={theme === "dark"}
            aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo noturno"}
            className={cn(
              "group mt-1 flex items-center rounded-xl text-xs text-[#CBD5E1] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]",
              compact ? "h-11 w-11 justify-center mx-auto" : "min-h-11 w-full gap-3 px-3 py-2.5",
            )}
            title={compact ? (theme === "dark" ? "Modo claro" : "Modo noturno") : undefined}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 shrink-0" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" />
            )}
            {!compact && (
              <span className="min-w-0 flex-1 truncate text-left">
                {theme === "dark" ? "Modo claro" : "Modo noturno"}
              </span>
            )}
          </button>

          {hasPin() && (
            <button
              type="button"
              onClick={() => lockTab()}
              className={cn(
                "group mt-1 flex items-center rounded-xl text-xs text-[#CBD5E1] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]",
                compact ? "h-11 w-11 justify-center mx-auto" : "min-h-11 w-full gap-3 px-3 py-2.5",
              )}
              title={compact ? "Travar painel" : undefined}
            >
              <Lock className="h-4 w-4 shrink-0" />
              {!compact && <span className="min-w-0 flex-1 truncate text-left">Travar painel</span>}
            </button>
          )}
          <button
            type="button"
            onClick={() => signOut()}
            className={cn(
              "group mt-1 flex items-center rounded-xl text-xs text-rose-300 transition-colors hover:bg-rose-500/10 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300",
              compact ? "h-11 w-11 justify-center mx-auto" : "min-h-11 w-full gap-3 px-3 py-2.5",
            )}
            title={compact ? "Sair" : undefined}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!compact && <span className="min-w-0 flex-1 truncate text-left">Sair</span>}
          </button>
        </div>
      </aside>

      <div
        className={cn(
          "flex flex-col transition-[padding] duration-500 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none",
          collapsed ? "lg:pl-20" : "lg:pl-[17.5rem]",
        )}
      >
        <header
          data-ella-avoid
          className="sticky top-0 z-30 h-[calc(4rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] border-b border-border bg-white/95 text-slate-900 shadow-sm shadow-black/5 backdrop-blur-xl dark:border-white/10 dark:bg-[#0B1026]/95 dark:text-white dark:shadow-black/10"
        >
          <div className="flex h-full items-center justify-between gap-2 px-3 sm:px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                onClick={() => setOpen(true)}
                aria-label="Abrir menu"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 dark:border-white/10 dark:bg-white/[0.05] dark:text-[#CBD5E1] dark:hover:bg-white/10 dark:hover:text-white lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <h1 className="max-w-[8rem] truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-white sm:max-w-[11rem] md:max-w-none md:text-base">
                  {title}
                </h1>
                <div className="hidden items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8] md:flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#22D3EE]" />
                  Decode Analytics
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 lg:gap-3">
              <Link
                to="/ella"
                aria-label="Falar com a Ella"
                title="Assistente Ella"
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-[#22D3EE]/30 bg-[#22D3EE]/10 p-1 pr-2.5 text-xs font-bold text-white transition hover:bg-[#22D3EE]/20 hover:border-[#22D3EE]/60"
              >
                <EllaAvatar size={26} alt="Ella" ringClassName="ring-1 ring-[#22D3EE]" />
                <span className="hidden sm:inline text-[#22D3EE]">Ella</span>
              </Link>
              <ThemeToggle className="shadow-none dark:border-white/10 dark:bg-white/[0.05] dark:text-[#CBD5E1] dark:hover:bg-white/10 dark:hover:text-white" />
              <NotificationsBell />
              <div className="mx-1 h-4 w-px bg-border dark:bg-white/10 md:mx-2" />
              <div className="flex items-center gap-2 md:gap-3">
                <div className="hidden text-right md:block">
                  <p className="max-w-[160px] truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {user?.email?.split("@")[0]}
                  </p>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#94A3B8]">
                    {isAdmin ? "Administrador" : ROLE_LABEL[roles[0]] || "Usuário"}
                  </p>
                </div>
                <Link
                  to="/profile"
                  aria-label={`Abrir perfil de ${displayName}`}
                  title="Meu perfil"
                  className="grid h-9 w-9 place-items-center overflow-hidden rounded-xl border border-white/10 bg-[#111A38] text-sm font-bold text-white transition-colors hover:border-[#22D3EE]/40 hover:bg-[#172347] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    userInitial
                  )}
                </Link>
              </div>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-4 sm:pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:p-5 lg:pb-5 xl:p-6">
          <div className="mx-auto w-full min-w-0 max-w-7xl [&>*]:min-w-0">{children}</div>
        </main>
      </div>

      <EllaFab audience="staff" />

      <nav
        data-ella-avoid
        aria-label="Navegação rápida"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0B1026]/98 pb-[env(safe-area-inset-bottom)] shadow-2xl backdrop-blur-2xl lg:hidden"
      >
        <ul className="mx-auto flex h-16 max-w-md items-center justify-around px-2">
          {["/dashboard", "/orders", "/production", "/pdv"]
            .map((to) => items.find((i) => i.to === to))
            .filter((i): i is NonNullable<typeof i> => Boolean(i))
            .slice(0, 4)
            .map((item) => {
              const active = isNavPathActive(path, item.to);
              const Icon = item.icon;
              return (
                <li key={item.to} className="flex-1">
                  <Link
                    to={item.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-12 flex-col items-center justify-center rounded-xl py-1 transition-all",
                      active
                        ? "bg-[#22D3EE]/10 text-[#22D3EE] font-semibold"
                        : "text-slate-400 hover:text-white active:scale-95",
                    )}
                  >
                    <Icon className="mb-0.5 h-5 w-5" />
                    <span className="text-[10px] leading-tight tracking-tight">
                      {item.label.split(" ")[0]}
                    </span>
                  </Link>
                </li>
              );
            })}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex h-12 w-full flex-col items-center justify-center rounded-xl py-1 text-slate-400 transition-all hover:text-white active:scale-95"
            >
              <MoreHorizontal className="mb-0.5 h-5 w-5" />
              <span className="text-[10px] leading-tight tracking-tight">Menu</span>
            </button>
          </li>
        </ul>
      </nav>

      {open && (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function currentTitle(path: string) {
  return currentNavItem(path, NAV)?.label || "Painel";
}
