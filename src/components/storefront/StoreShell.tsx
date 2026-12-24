import type { CSSProperties, ReactNode } from "react";
import { INSTAGRAM_ACCOUNTS } from "@/components/storefront/tokens";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Search,
  ShoppingCart,
  User,
  MessageCircle,
  Menu,
  Tag,
  Phone,
  Mail,
  Instagram,
  X,
  CheckCircle,
  FileText,
  Home,
  LayoutGrid,
  Share2,
} from "lucide-react";
import { STORE_CATEGORIES } from "./tokens";

const SOLUTION_CATEGORIES = STORE_CATEGORIES.filter(({ slug }) =>
  ["Manutenção de Computadores", "Social Media", "Design Gráfico", "Programação"].includes(slug),
);
import { useCompanyInfo, useWaLink } from "@/hooks/useCompanyInfo";
import { useCart } from "@/lib/cart-context";
import { EllaFab } from "@/components/EllaFab";
import { ChristmasSnow } from "@/components/ChristmasSnow";
import { ChristmasPopup } from "@/components/ChristmasPopup";
import { ChristmasMusic } from "@/components/ChristmasMusic";
import { christmasActive } from "@/lib/christmas";
import { openCookiePreferences } from "@/components/CookieConsentBanner";
import { referralShareUrl } from "@/lib/referral";
import { useEffect, useState } from "react";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetClose,
} from "@/components/ui/sheet";

export function StoreShell({ children }: { children: ReactNode }) {
  const info = useCompanyInfo();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const natal = christmasActive(info.christmasMode) && pathname !== "/carrinho";
  return (
    <div
      className="storefront-dark min-h-dvh bg-[var(--store-bg)] text-slate-100"
      style={
        {
          fontFamily: "var(--store-font)",
          "--store-bg": info.brandBackground,
          "--store-primary": info.brandSecondary,
          "--store-primary-light": info.brandPrimary,
          "--store-secondary": info.brandPrimary,
          "--store-accent": info.brandAccent,
        } as CSSProperties
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[10000] focus:rounded-lg focus:bg-[#22D3EE] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-[#080C16]"
      >
        Pular para o conteúdo principal
      </a>
      {natal ? <ChristmasSnow /> : null}
      {natal ? <ChristmasPopup /> : null}
      {natal ? <ChristmasMusic /> : null}
      <TopPromoBar />
      <StoreHeader />
      <CategoryNav />
      <main id="main-content" className="min-h-[60vh] pb-20 md:pb-0">
        {children}
      </main>
      <StoreFooter />
      <MobileBottomNav />
      <EllaFab audience="public" />
      <FloatingWhatsApp />
    </div>
  );
}

function CartButton() {
  const { count } = useCart();
  return (
    <Link
      to="/carrinho"
      className="relative flex items-center gap-1.5 rounded-lg bg-[var(--store-primary)] px-3 py-2 text-sm font-bold text-white hover:bg-[var(--store-primary-light)]"
    >
      <ShoppingCart className="h-4 w-4" />
      Carrinho
      <span className="ml-1 rounded-full bg-[var(--store-secondary)] px-1.5 text-[10px] font-extrabold text-[var(--store-primary-dark)]">
        {count}
      </span>
    </Link>
  );
}

function CartCountBadge() {
  const { count } = useCart();
  return (
    <span className="ml-auto rounded-full bg-[var(--store-primary)] px-2 py-0.5 text-[10px] font-extrabold text-white">
      {count}
    </span>
  );
}

function TopPromoBar() {
  return (
    <div className="safe-area-top bg-[var(--store-secondary)] text-[var(--store-primary-dark)]">
      <div className="mx-auto flex min-h-9 max-w-[1280px] items-center justify-center gap-1 px-3 py-1.5 text-center text-[11px] font-semibold leading-tight sm:min-h-10 sm:gap-2 sm:px-4 sm:py-2 sm:text-[13px] md:text-sm">
        <Tag className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">
          Código de boas-vindas:{" "}
          <strong className="inline-block rounded-md bg-[var(--store-primary)] px-2 py-0.5 text-[var(--store-secondary)]">
            BEMVINDO10
          </strong>
        </span>
      </div>
    </div>
  );
}

function StoreHeader() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        setCompact(window.scrollY > 48);
        ticking = false;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [q, setQ] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const info = useCompanyInfo();
  const waLink = useWaLink();
  const { count } = useCart();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const menuCategories =
    pathname === "/"
      ? STORE_CATEGORIES.filter(
          ({ slug }) =>
            ![
              "Manutenção de Computadores",
              "Social Media",
              "Design Gráfico",
              "Programação",
            ].includes(slug),
        )
      : STORE_CATEGORIES;
  return (
    <header
      data-ella-avoid
      data-compact={compact || undefined}
      className="store-sticky-header sticky z-40 border-b border-[var(--store-border)] bg-[var(--store-surface)]/95 shadow-[0_1px_0_rgba(255,255,255,0.04)] backdrop-blur transition-shadow duration-300 data-[compact]:shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
    >
      <div
        className={`mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-3 transition-[padding] duration-300 motion-reduce:transition-none sm:px-4 md:gap-6 ${
          compact ? "py-1.5 sm:py-2 md:py-2" : "py-2 sm:py-3 md:py-4"
        }`}
      >
        <Link
          to="/"
          aria-label="Logo Decode Analytics"
          className="flex shrink-0 items-center gap-2 sm:gap-3 transition-transform hover:scale-[1.02]"
        >
          <img
            src="/brand/decode-logo.png"
            alt={info.name}
            className={`w-auto brand-logo rounded-md bg-black p-1 object-contain transition-[height] duration-300 motion-reduce:transition-none ${
              compact ? "h-8 sm:h-9 md:h-10" : "h-10 sm:h-12 md:h-14"
            }`}
          />
          <div className="leading-tight hidden sm:block">
            <div
              className="font-display text-lg sm:text-2xl leading-none text-[#22D3EE]"
              style={{ letterSpacing: "0.04em" }}
            >
              {info.name.toUpperCase()}
            </div>
            <div className="text-[8px] sm:text-[10px] font-bold uppercase tracking-[0.15em] sm:tracking-[0.2em] text-[#A78BFA]">
              Design & Soluções
            </div>
          </div>
        </Link>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            window.location.href = `/produtos?q=${encodeURIComponent(q)}`;
          }}
          className="relative hidden flex-1 max-w-2xl lg:block"
          role="search"
        >
          <label htmlFor="store-search" className="sr-only">
            O que você está procurando?
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--store-text-light)] sm:left-4 sm:h-5 sm:w-5" />
          <input
            id="store-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="O que você está procurando?"
            className="h-10 w-full min-w-0 rounded-[var(--store-radius-lg)] border border-[var(--store-border)] bg-white pl-10 pr-20 text-base sm:h-11 sm:pl-12 sm:pr-28 outline-none transition-all placeholder:text-[var(--store-text-light)] focus:border-[var(--store-primary-light)] focus:ring-4 focus:ring-[var(--store-primary-light)]/15"
          />
          <button
            type="submit"
            className="absolute right-1 top-1/2 inline-flex h-8 -translate-y-1/2 items-center justify-center rounded-[var(--store-radius-md)] bg-[var(--store-primary)] px-3 text-[10px] font-bold uppercase tracking-wide text-white transition-colors hover:bg-[var(--store-primary-light)] md:px-4 md:text-sm"
          >
            Buscar
          </button>
        </form>

        <nav className="hidden items-center gap-2 lg:flex">
          <Link
            to="/orcamento"
            data-ella-avoid
            className="flex items-center gap-1.5 rounded-lg border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-3 py-2 text-sm font-bold text-[#22D3EE] transition hover:bg-[#22D3EE]/20"
          >
            <FileText className="h-4 w-4 text-[#22D3EE]" />
            Orçamento
          </Link>
          <a
            href={waLink("Olá! Vim do site da Decode Analytics.")}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-100 hover:bg-white/10"
          >
            <MessageCircle className="h-4 w-4 text-[var(--store-success)]" />
            Atendimento
          </a>
          <a
            href="/auth"
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--store-text)] hover:bg-[var(--store-surface-soft)]"
          >
            <User className="h-4 w-4" />
            Entrar
          </a>
          <CartButton />
        </nav>

        <div className="flex items-center gap-2">
          <Link
            to="/carrinho"
            className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--store-border)] bg-white lg:hidden hover:bg-[var(--store-surface-soft)]"
          >
            <ShoppingCart className="h-5 w-5 text-[var(--store-primary)]" />
            <span className="absolute -right-1 -top-1 rounded-full bg-[var(--store-secondary)] px-1.5 text-[9px] font-extrabold text-[var(--store-primary-dark)] shadow-sm">
              {count}
            </span>
          </Link>

          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Menu"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[var(--store-border)] bg-white lg:hidden transition-colors hover:bg-[var(--store-surface-soft)]"
              >
                <Menu className="h-5 w-5 text-[var(--store-primary)]" />
              </button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="!w-[85%] sm:!w-80 !bg-[#0B1026] !text-white p-0 flex flex-col [&>button.absolute]:hidden"
              style={{ backgroundColor: "#0B1026", color: "#F8FAFC", opacity: 1, zIndex: 60 }}
            >
              <div className="flex items-center justify-between border-b border-white/10 bg-[#0B1026] px-6 py-5 text-white">
                <div className="flex items-center gap-3">
                  <img
                    src={info.logoUrl || "/brand/decode-logo.png"}
                    alt={info.name}
                    className="h-10 w-auto brand-logo rounded-md bg-black p-1 object-contain"
                  />
                  <div className="leading-tight">
                    <div className="text-sm font-extrabold text-cyan-300">{info.name}</div>
                    <div className="text-[9px] font-bold uppercase tracking-[0.15em] text-violet-300">
                      Design & Soluções
                    </div>
                  </div>
                </div>
                <SheetClose className="rounded-lg p-2 text-slate-100 hover:bg-white/10">
                  <X className="h-5 w-5 text-slate-100" />
                </SheetClose>
              </div>

              <nav
                className="flex-1 overflow-y-auto bg-[#0B1026] py-2 text-white"
                style={{ color: "#F8FAFC", backgroundColor: "#0B1026" }}
              >
                {/* Categorias */}
                <div className="border-b border-white/10 bg-[#0B1026] px-6 py-4 text-white">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-300 mb-3">
                    {pathname === "/" ? "Soluções" : "Categorias"}
                  </h3>
                  <div className="space-y-2">
                    <Link
                      to="/produtos"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block rounded-lg bg-[var(--store-primary)] px-3 py-2 text-sm font-bold text-white transition hover:bg-[var(--store-primary-light)]"
                    >
                      Ver catálogo completo
                    </Link>
                    <Link
                      to="/orcamento"
                      onClick={() => setMobileMenuOpen(false)}
                      className="block rounded-lg border border-[#22D3EE]/30 px-3 py-2 text-sm font-bold text-[#22D3EE] transition hover:bg-white/10"
                    >
                      Solicitar orçamento
                    </Link>
                    {menuCategories.map((c) => (
                      <Link
                        key={c.slug}
                        to="/produtos"
                        search={{ cat: c.slug }}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block px-3 py-2 rounded-lg text-sm font-medium text-slate-100 hover:bg-white/10 transition-colors"
                      >
                        {c.label}
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="border-b border-white/10 bg-[#0B1026] px-6 py-4 text-slate-100">
                  <h3 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-slate-300">
                    Minha Conta
                  </h3>
                  <div className="space-y-2">
                    <a
                      href="/auth"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-100 transition-colors hover:bg-white/10"
                    >
                      <User className="h-4 w-4 text-[var(--store-primary)]" />
                      Entrar na conta
                    </a>
                    <Link
                      to="/carrinho"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-100 transition-colors hover:bg-white/10"
                    >
                      <ShoppingCart className="h-4 w-4 text-cyan-300" />
                      Carrinho
                      <CartCountBadge />
                    </Link>
                  </div>
                </div>

                <div className="bg-[#0B1026] px-6 py-4 text-white">
                  <h3 className="mb-3 text-[10px] font-bold uppercase tracking-widest text-slate-300">
                    Atendimento
                  </h3>
                  <a
                    href={waLink("Olá! Vim do site da Decode Analytics.")}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-3 rounded-lg bg-white/5 px-3 py-3 text-sm font-medium text-slate-100 transition-colors hover:bg-white/10"
                  >
                    <MessageCircle className="h-4 w-4 text-[var(--store-success)]" />
                    <div>
                      <div className="font-semibold text-emerald-300">WhatsApp</div>
                      <div className="text-xs text-slate-300">{info.whatsappDisplay}</div>
                    </div>
                  </a>
                </div>
              </nav>

              {/* Footer do menu */}
              <div className="border-t border-white/10 bg-[#080C1F] px-6 py-4 text-slate-100">
                <p className="text-xs text-slate-300 leading-relaxed mb-3">
                  Soluções digitais, design e tecnologia pensadas para fazer seu negócio avançar.
                </p>
                <div className="flex gap-2">
                  {INSTAGRAM_ACCOUNTS.map((ig) => (
                    <a
                      key={ig.url}
                      href={ig.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Instagram ${ig.handle}`}
                      className="grid h-11 w-11 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-100 transition-colors hover:bg-white/10 hover:text-cyan-300"
                    >
                      <Instagram className="h-4 w-4" />
                    </a>
                  ))}
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          window.location.href = `/produtos?q=${encodeURIComponent(q)}`;
        }}
        className={`border-t border-white/10 px-3 transition-[padding,opacity] duration-300 motion-reduce:transition-none lg:hidden ${
          compact ? "pointer-events-none h-0 overflow-hidden border-t-0 py-0 opacity-0" : "py-3"
        }`}
        role="search"
      >
        <label htmlFor="store-search-mobile" className="sr-only">
          Buscar produtos e serviços
        </label>
        <div className="relative mx-auto flex max-w-[1280px] items-center">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 h-4 w-4 text-slate-500"
          />
          <input
            id="store-search-mobile"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar produtos e serviços"
            className="h-11 w-full rounded-xl border border-white/15 bg-white pl-10 pr-24 text-base text-slate-900 outline-none placeholder:text-slate-500 focus:border-[#22D3EE] focus:ring-4 focus:ring-[#22D3EE]/20"
          />
          <button
            type="submit"
            className="absolute right-1 inline-flex h-9 items-center justify-center rounded-lg bg-[#087CF0] px-4 text-xs font-extrabold text-white transition hover:bg-[#075BB5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE]"
          >
            Buscar
          </button>
        </div>
      </form>
    </header>
  );
}

function CategoryNav() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (pathname === "/") {
    const storefrontCategories = STORE_CATEGORIES.filter(
      ({ slug }) =>
        !["Manutenção de Computadores", "Social Media", "Design Gráfico", "Programação"].includes(
          slug,
        ),
    );
    return (
      <nav
        aria-label="Categorias de produtos"
        className="hidden border-b border-white/10 bg-[#080C1F] md:block"
      >
        <div className="mx-auto flex max-w-[1280px] items-center gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Link
            to="/produtos"
            className="shrink-0 rounded-full bg-[#087CF0] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#075BB5]"
          >
            Todos os produtos
          </Link>
          {storefrontCategories
            .filter(({ slug }) => slug !== "todos")
            .slice(0, 8)
            .map((category) => (
              <Link
                key={category.slug}
                to="/produtos"
                search={{ cat: category.slug }}
                className="shrink-0 rounded-full px-3 py-2 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                {category.label}
              </Link>
            ))}
          <a
            href="#contato"
            className="ml-auto shrink-0 rounded-full px-4 py-2 text-sm font-semibold text-[#22D3EE] transition hover:bg-white/10"
          >
            Atendimento <span aria-hidden="true">↗</span>
          </a>
        </div>
      </nav>
    );
  }
  return (
    <nav
      aria-label="Categorias"
      className="hidden border-b border-[var(--store-border)] bg-[var(--store-surface)] md:block"
    >
      <div className="mx-auto flex max-w-[1280px] gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {STORE_CATEGORIES.map((c) => (
          <Link
            key={c.slug}
            to="/produtos"
            search={{ cat: c.slug }}
            className="shrink-0 rounded-full px-4 py-2 text-sm font-semibold text-[var(--store-text-muted)] transition-colors hover:bg-[var(--store-surface-soft)] hover:text-[var(--store-primary)]"
            activeProps={{
              className:
                "shrink-0 rounded-full bg-[var(--store-primary)] px-4 py-2 text-sm font-semibold text-white",
            }}
          >
            {c.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

function BusinessStatus() {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const update = () => {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Sao_Paulo",
        weekday: "long",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date());
      const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
      const day = values.weekday;
      const minute = Number(values.hour) * 60 + Number(values.minute);
      const start = day === "Saturday" ? 9 * 60 : day === "Sunday" ? 24 * 60 : 8 * 60;
      const end = day === "Saturday" ? 16 * 60 : day === "Sunday" ? 0 : 22 * 60;
      setOpen(day !== "Sunday" && minute >= start && minute < end);
    };
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="mb-2 flex items-center gap-2 text-xs font-bold">
      <span className={`h-2 w-2 rounded-full ${open ? "bg-emerald-400" : "bg-slate-400"}`} />
      <span className={open ? "text-emerald-300" : "text-slate-300"}>
        {open === null ? "Horário de atendimento" : open ? "Aberto agora" : "Fechado agora"}
      </span>
      <span className="font-normal text-white/50">· horário de Brasília</span>
    </div>
  );
}

function StoreFooter() {
  const info = useCompanyInfo();
  const waLink = useWaLink();
  return (
    <footer className="mt-16 bg-[var(--store-primary-dark)] pb-28 text-white md:pb-0">
      <div className="mx-auto grid max-w-[1280px] gap-10 px-4 py-12 md:grid-cols-4">
        <div>
          <div className="flex items-center gap-3">
            <img
              src={info.logoUrl || "/brand/decode-logo.png"}
              alt={info.name}
              className="h-16 w-auto brand-logo rounded-md bg-black p-1 object-contain"
            />
            <div>
              <div className="text-lg font-extrabold uppercase">Decode Analytics</div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--store-secondary)]">
                Design & Soluções
              </div>
            </div>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-white/70">
            Tecnologia, design e presença digital para ajudar sua marca a crescer.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {INSTAGRAM_ACCOUNTS.map((ig) => (
              <a
                key={ig.url}
                href={ig.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm transition-colors hover:bg-white/20"
              >
                <Instagram className="h-4 w-4" /> {ig.handle}
              </a>
            ))}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--store-secondary)]">
            Soluções
          </h3>
          <ul className="mt-2 text-sm text-white/70">
            {SOLUTION_CATEGORIES.map((c) => (
              <li key={c.slug}>
                <Link
                  to="/produtos"
                  search={{ cat: c.slug }}
                  className="inline-flex min-h-11 items-center transition-colors hover:text-white"
                >
                  {c.label}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            to="/produtos"
            className="mt-3 inline-flex min-h-10 items-center text-xs font-bold text-[var(--store-secondary)] hover:text-white"
          >
            Ver catálogo completo <span aria-hidden="true">↗</span>
          </Link>
        </div>
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--store-secondary)]">
            Atendimento
          </h3>
          <ul className="mt-4 space-y-3 text-sm text-white/70">
            <li className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 shrink-0" />
              <a
                href={waLink("Olá! Vim do site.")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                WhatsApp {info.whatsappDisplay}
              </a>
            </li>
            <li className="flex items-start gap-2">
              <Phone className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <BusinessStatus />
                {info.hours.map((h) => (
                  <div key={h.day}>
                    <strong className="text-white/90">{h.day}:</strong> {h.time}
                  </div>
                ))}
              </div>
            </li>
            <li className="flex items-start gap-2">
              <Mail className="mt-0.5 h-4 w-4 shrink-0" /> {info.email}
            </li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--store-secondary)]">
            Institucional
          </h3>
          <ul className="mt-2 text-sm text-white/70">
            <li>
              <Link
                to="/produtos"
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                Catálogo completo
              </Link>
            </li>
            <li>
              <Link
                to="/auth"
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                Minha conta
              </Link>
            </li>
            <li>
              <Link
                to="/privacidade"
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                Política de Privacidade
              </Link>
            </li>
            <li>
              <Link
                to="/termos"
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                Termos de Uso
              </Link>
            </li>
            <li>
              <Link
                to="/reembolso"
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                Trocas, devoluções e cancelamentos
              </Link>
            </li>
            <li>
              <Link
                to="/cookies"
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                Política de Cookies
              </Link>
            </li>
            <li>
              <button
                type="button"
                onClick={openCookiePreferences}
                className="inline-flex min-h-11 items-center transition-colors hover:text-white"
              >
                Gerenciar cookies
              </button>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-white/50 md:flex-row">
          <p>© {new Date().getFullYear()} Decode Analytics. Todos os direitos reservados.</p>
          <p>Feito com cuidado para sua marca brilhar.</p>
          <ReferralShareButton />
        </div>
      </div>
    </footer>
  );
}

function ReferralShareButton() {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = referralShareUrl(window.location.origin);
    const text = "Conhece a Decode Analytics? Design, sites e personalizados em Carapicuíba/SP.";
    try {
      if (navigator.share) {
        await navigator.share({ title: "Decode Analytics", text, url });
        return;
      }
      throw new Error("share indisponível");
    } catch {
      try {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      } catch {
        /* sem clipboard: nada a fazer */
      }
    }
  };
  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 px-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE]"
    >
      <Share2 className="h-4 w-4" aria-hidden="true" />
      {copied ? "Link copiado!" : "Indicar a Decode"}
    </button>
  );
}

function MobileBottomNav() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { count } = useCart();
  const items = [
    { to: "/", label: "Início", Icon: Home, active: pathname === "/" },
    {
      to: "/produtos",
      label: "Catálogo",
      Icon: LayoutGrid,
      active: pathname.startsWith("/produtos") || pathname.startsWith("/produto"),
    },
    { to: "/orcamento", label: "Orçamento", Icon: FileText, active: pathname === "/orcamento" },
    { to: "/carrinho", label: "Carrinho", Icon: ShoppingCart, active: pathname === "/carrinho" },
    { to: "/auth", label: "Conta", Icon: User, active: pathname === "/auth" },
  ] as const;
  return (
    <nav
      data-ella-avoid
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0B1026]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map(({ to, label, Icon, active }) => (
          <li key={to}>
            <Link
              to={to}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                active ? "text-[#22D3EE]" : "text-slate-300 active:text-white"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
              {label === "Carrinho" && count > 0 && (
                <span className="absolute right-[calc(50%-1.35rem)] top-1.5 rounded-full bg-[#22D3EE] px-1.5 text-[9px] font-extrabold text-[#080C16]">
                  {count}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-[#22D3EE]"
                />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function FloatingWhatsApp() {
  const waLink = useWaLink();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // No carrinho o checkout fica na coluna da direita: o WhatsApp vai
  // para a esquerda e acima da barra fixa, nunca cobrindo botões nem
  // opções de pagamento. No restante do site segue no canto direito.
  const onCart = pathname === "/carrinho";
  return (
    <a
      href={waLink("Olá! Gostaria de um orçamento.")}
      target="_blank"
      rel="noopener noreferrer"
      data-ella-avoid
      aria-label="Falar no WhatsApp"
      style={
        onCart
          ? { left: "calc(env(safe-area-inset-left) + 1.25rem)", right: "auto" }
          : { right: "calc(env(safe-area-inset-right) + 1.25rem)" }
      }
      className={`fixed z-40 grid h-14 w-14 place-items-center rounded-full bg-[var(--store-success)] text-white shadow-lg transition-transform hover:scale-110 ${
        onCart
          ? "bottom-[calc(env(safe-area-inset-bottom)+10rem)] md:bottom-[calc(env(safe-area-inset-bottom)+6.5rem)] lg:bottom-[calc(env(safe-area-inset-bottom)+1.25rem)]"
          : "bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] md:bottom-[calc(env(safe-area-inset-bottom)+1.25rem)]"
      }`}
    >
      <MessageCircle className="h-7 w-7" />
    </a>
  );
}
