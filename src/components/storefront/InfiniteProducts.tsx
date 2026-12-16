import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Plus, Star } from "lucide-react";
import { useStoreProducts } from "./useStoreProducts";
import { brl } from "./tokens";
import type { StoreProduct } from "./ProductCard";
import { useShowPrices } from "@/hooks/useCompanyInfo";
import { SmartImage } from "./SmartImage";
import { resolveProductFallbackImage, resolveProductImage } from "./productImages";
import { trackCardClick, trackCta, trackInfinitePage } from "@/lib/analytics";

const PAGE = 8;

export function InfiniteProducts() {
  const { data, isLoading, isError, refetch, isFetching } = useStoreProducts();
  // Reforça o fallback visual na vitrine inicial mesmo quando image_url vier vazio
  // ou com um caminho legado que não existe mais no armazenamento.
  const all = useMemo(
    () =>
      (data ?? []).map((product) => ({
        ...product,
        image_url: resolveProductImage(
          product.image_url,
          product.category,
          product.slug ?? product.id ?? product.name,
        ),
      })),
    [data],
  );
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = visibleCount < all.length;

  useEffect(() => {
    if (!hasMore || !sentinel.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((count) => Math.min(count + PAGE, all.length));
        }
      },
      { rootMargin: "0px 0px 300px 0px" },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, visibleCount, all.length]);

  // Registra o catálogo inteiro disponível na landing page.
  useEffect(() => {
    if (all.length)
      trackInfinitePage(
        Math.ceil(Math.min(visibleCount, all.length) / PAGE),
        Math.min(visibleCount, all.length),
      );
  }, [all.length, visibleCount]);

  if (isLoading) {
    return (
      <section className="mx-auto w-full max-w-[1280px] px-4 py-12">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="animate-pulse rounded-[var(--store-radius-lg)] bg-[var(--store-surface-soft)]"
              style={{ minHeight: 280 }}
            />
          ))}
        </div>
      </section>
    );
  }

  if (isError) {
    return (
      <section
        className="mx-auto w-full max-w-[1280px] px-4 py-12"
        aria-labelledby="all-products-title"
      >
        <div className="rounded-2xl border border-white/10 bg-[#0B1026] p-6 text-sm text-slate-300">
          <h2 id="all-products-title" className="font-display text-2xl font-bold text-white">
            Todos os produtos
          </h2>
          <p className="mt-2">Não foi possível carregar o catálogo agora.</p>
          <Link
            to="/produtos"
            className="mt-3 inline-flex min-h-10 items-center font-bold text-[#22D3EE]"
          >
            Abrir catálogo completo →
          </Link>
        </div>
      </section>
    );
  }

  if (!all.length) {
    return (
      <section className="bg-[var(--store-bg)] py-12 sm:py-16">
        <div className="mx-auto w-full max-w-[1280px] px-4">
          <div className="rounded-2xl border border-white/10 bg-[#0B1026] p-6 text-center text-slate-300 sm:p-10">
            <h2 className="font-display text-3xl font-bold text-white">Nossos produtos</h2>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-400">
              Não conseguimos exibir o catálogo neste momento. Tente atualizar a lista; seus
              produtos não foram apagados.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>
                {isFetching ? "Atualizando..." : "Tentar novamente"}
              </Button>
              <Link
                to="/produtos"
                className="inline-flex min-h-10 items-center font-bold text-[#22D3EE]"
              >
                Abrir catálogo completo →
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-[var(--store-bg)] py-12 sm:py-16">
      <div className="mx-auto w-full max-w-[1280px] px-4">
        <header className="mb-6 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[var(--store-accent)]">
              Catálogo Decode completo
            </p>
            <h2 className="font-display mt-1 text-4xl leading-none text-white sm:text-5xl lg:text-6xl">
              TODOS OS PRODUTOS
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              {all.length} {all.length === 1 ? "produto ativo" : "produtos ativos"} no catálogo —
              role para explorar todos.
            </p>
          </div>
          <Link
            to="/produtos"
            className="inline-flex min-h-11 items-center gap-1 text-xs font-extrabold uppercase tracking-[0.18em] text-[#22D3EE] transition-colors hover:text-white"
            onClick={() =>
              trackCta({
                cta_id: "infinite_view_all",
                cta_label: "Ver catálogo completo",
                section: "infinite_products",
                destination: "/produtos",
                channel: "internal",
              })
            }
          >
            Ver catálogo completo →
          </Link>
        </header>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {all.slice(0, visibleCount).map((p, idx) => (
            <FeedCard
              key={`${p.id}-${idx}`}
              product={p}
              index={idx}
              page={Math.floor(idx / PAGE) + 1}
            />
          ))}
        </div>

        <div ref={sentinel} className="mt-10 flex min-h-12 flex-col items-center gap-3">
          {hasMore && (
            <Button
              variant="outline"
              onClick={() => setVisibleCount((count) => Math.min(count + PAGE, all.length))}
            >
              Ver mais produtos
            </Button>
          )}
          <p role="status" className="text-center text-sm text-muted-foreground">
            {Math.min(visibleCount, all.length)} de {all.length} produtos
          </p>
        </div>
      </div>
    </section>
  );
}

function FeedCard({
  product,
  index,
  page,
}: {
  product: StoreProduct;
  index: number;
  page: number;
}) {
  const slug = product.slug ?? product.id;
  const rating = product.rating ? Number(product.rating) : null;
  const showPrices = useShowPrices();
  return (
    <Link
      to="/produto/$slug"
      params={{ slug }}
      className="store-bento-card group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0B1026] p-3 text-[#F8FAFC] shadow-[0_14px_36px_rgba(0,0,0,.18)] animate-fade-in hover:border-[#22D3EE]/35 hover:shadow-[0_18px_42px_rgba(8,124,240,.12)]"
      style={{ animationDelay: `${(index % PAGE) * 50}ms`, animationFillMode: "both" }}
      onClick={() =>
        trackCardClick({
          card_id: product.id,
          card_title: product.name,
          card_type: "product",
          section: "infinite_products",
          position: index + 1,
          infinite_page_at_click: page,
          price: product.base_price != null ? Number(product.base_price) : null,
          category: product.category ?? null,
        })
      }
    >
      <div className="relative mb-3 aspect-square overflow-hidden rounded-[var(--store-radius-md)] bg-white/5">
        <SmartImage
          src={product.image_url}
          fallbackSrc={resolveProductFallbackImage(product.category)}
          alt={product.name}
          className="brightness-[1.02] contrast-[1.05] saturate-[1.08] transition-transform duration-500 group-hover:scale-110"
        />
        {product.badge && (
          <span className="absolute left-2 top-2 rounded-sm bg-[#22D3EE] px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#0B1026]">
            {product.badge}
          </span>
        )}
      </div>
      <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[var(--store-text-muted)]">
        {product.category ?? "Personalizado"}
      </p>
      <h4 className="mt-0.5 line-clamp-2 text-sm font-bold leading-snug sm:text-[15px]">
        {product.name}
      </h4>
      <div className="mt-auto flex items-end justify-between gap-2 pt-3">
        <div className="min-w-0">
          {rating != null && (
            <div className="flex items-center gap-1 text-[var(--store-gold)]">
              <Star className="h-3 w-3 fill-current" />
              <span className="text-[11px] font-bold text-white">{rating.toFixed(1)}</span>
            </div>
          )}
          {showPrices ? (
            <p className="font-display text-2xl leading-none">{brl(product.base_price)}</p>
          ) : (
            <p className="font-display text-base leading-none">Sob consulta</p>
          )}
        </div>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--store-radius-sm)] bg-gradient-to-br from-[#087CF0] to-[#7138F5] text-white transition-all group-hover:from-[#22D3EE] group-hover:to-[#087CF0] group-hover:text-[#0B1026]">
          <Plus className="h-4 w-4" />
        </span>
      </div>
    </Link>
  );
}
