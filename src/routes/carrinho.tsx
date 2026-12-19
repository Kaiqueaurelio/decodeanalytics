import { createFileRoute, Link } from "@tanstack/react-router";
import { useCart } from "@/lib/cart-context";
import { brl } from "@/components/storefront/tokens";
import { useShowPrices, useWaLink } from "@/hooks/useCompanyInfo";
import { StoreShell } from "@/components/storefront/StoreShell";
import { SmartImage } from "@/components/storefront/SmartImage";
import { resolveProductFallbackImage } from "@/components/storefront/productImages";
import { ShoppingCart, Trash2, Minus, Plus, ArrowRight, MessageCircle } from "lucide-react";
import { CheckoutPanel } from "@/components/storefront/CheckoutPanel";
import { estimateCouponDiscount } from "@/lib/coupon";
import { useMemo, useState } from "react";

export const Route = createFileRoute("/carrinho")({
  head: () => ({
    meta: [
      { title: "Carrinho — Decode Analytics" },
      {
        name: "description",
        content: "Revise seus produtos e finalize seu pedido na Decode Analytics.",
      },
    ],
  }),
  component: CartPage,
});

function CartPage() {
  const waLink = useWaLink();
  const showPrices = useShowPrices();
  const money = (v: number) => (showPrices && v > 0 ? brl(v) : "Sob consulta");
  const { items, count, total, updateQuantity, removeItem, clear } = useCart();
  const [coupon, setCoupon] = useState("");
  const discount = estimateCouponDiscount(coupon, total);
  const totalWithDiscount = total - discount;

  const message = useMemo(() => {
    const lines = items.map((item: { name: string; quantity: number; price: number }) =>
      showPrices
        ? `• ${item.name} — ${item.quantity}x ${brl(item.price)} = ${brl(item.price * item.quantity)}`
        : `• ${item.name} — ${item.quantity}x`,
    );
    return showPrices
      ? `Olá! Estou finalizando um pedido no site:\n\n${lines.join("\n")}\n\n*Total: ${brl(totalWithDiscount)}*${discount > 0 ? ` (cupom ${coupon.trim().toUpperCase()}: -${brl(discount)})` : ""}\n\nPodemos prosseguir?`
      : `Olá! Gostaria de um orçamento para:\n\n${lines.join("\n")}\n\nPodem me passar os valores?`;
  }, [items, totalWithDiscount, discount, coupon, showPrices]);

  if (items.length === 0) {
    return (
      <StoreShell>
        <section className="mx-auto max-w-[1280px] px-4 py-16 text-center">
          <ShoppingCart className="mx-auto h-12 w-12 text-[var(--store-text-light)]" />
          <h1 className="mt-4 text-2xl font-extrabold text-[var(--store-primary)]">
            Seu carrinho está vazio
          </h1>
          <p className="mt-2 text-sm text-[var(--store-text-muted)]">
            Explore nosso catálogo e adicione produtos personalizados.
          </p>
          <Link
            to="/produtos"
            className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-[var(--store-radius-md)] bg-[var(--store-primary)] px-5 text-sm font-bold text-white hover:bg-[var(--store-primary-light)]"
          >
            Ver catálogo <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </StoreShell>
    );
  }

  return (
    <StoreShell>
      <section className="mx-auto max-w-[1280px] px-3 sm:px-4 py-6 sm:py-12 pb-60 md:pb-40 lg:pb-12">
        <h1 className="text-2xl font-extrabold text-[var(--store-primary)] sm:text-3xl">
          Carrinho
        </h1>
        <p className="mt-1 text-sm text-[var(--store-text-muted)]">
          {count} {count === 1 ? "item" : "itens"}
        </p>

        <div className="mt-6 grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-3">
            {items.map(
              (item: {
                id: string;
                name: string;
                category: string | null;
                price: number;
                quantity: number;
                image_url?: string | null;
              }) => (
                <div
                  key={item.id}
                  className="flex min-w-0 flex-wrap items-center gap-3 rounded-[var(--store-radius-lg)] border border-[var(--store-border)] bg-white p-3 shadow-[var(--store-shadow-sm)] sm:flex-nowrap sm:gap-4 sm:p-4"
                >
                  <div className="grid h-14 w-14 shrink-0 sm:h-16 sm:w-16 place-items-center rounded-[var(--store-radius-md)] bg-[var(--store-surface-soft)] text-2xl">
                    <SmartImage
                      src={item.image_url}
                      fallbackSrc={resolveProductFallbackImage(item.category)}
                      alt={item.name}
                      className="h-full w-full rounded-[var(--store-radius-md)]"
                    />
                  </div>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-sm font-bold text-[var(--store-text)]">
                      {item.name}
                    </p>
                    <p className="text-xs text-[var(--store-text-muted)]">
                      {item.category ?? "Personalizado"}
                      {showPrices ? ` · ${brl(item.price)} un` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2" data-ella-avoid>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.id, item.quantity - 1)}
                      className="grid h-10 w-10 sm:h-9 sm:w-9 place-items-center rounded-lg border border-[var(--store-border)] bg-white text-[var(--store-text)] hover:bg-[var(--store-surface-soft)] active:scale-95"
                      aria-label="Diminuir quantidade"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center text-sm font-bold text-[var(--store-text)]">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.id, item.quantity + 1)}
                      className="grid h-10 w-10 sm:h-9 sm:w-9 place-items-center rounded-lg border border-[var(--store-border)] bg-white text-[var(--store-text)] hover:bg-[var(--store-surface-soft)] active:scale-95"
                      aria-label="Aumentar quantidade"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="hidden min-w-[5rem] text-right text-sm font-bold text-[var(--store-primary)] sm:block">
                    {money(item.price * item.quantity)}
                  </p>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="grid h-10 w-10 sm:h-9 sm:w-9 place-items-center rounded-lg text-[var(--store-text-light)] hover:bg-red-50 hover:text-red-600"
                    aria-label="Remover item"
                  >
                    <Trash2 className="h-4 w-4 sm:h-4 sm:w-4" />
                  </button>
                </div>
              ),
            )}

            <div className="flex justify-end">
              <button
                type="button"
                data-ella-avoid
                onClick={clear}
                className="text-xs font-semibold text-[var(--store-text-muted)] underline hover:text-[var(--store-danger)]"
              >
                Esvaziar carrinho
              </button>
            </div>
          </div>

          <aside className="min-w-0 space-y-4" id="checkout" data-ella-avoid>
            <CheckoutPanel
              items={items}
              whatsappMessage={message}
              coupon={coupon}
              onCouponChange={setCoupon}
            />
            <Link
              to="/produtos"
              className="flex h-11 items-center justify-center gap-2 rounded-[var(--store-radius-md)] border border-[var(--store-border)] bg-white text-sm font-bold text-[var(--store-primary)] hover:bg-[var(--store-surface-soft)]"
            >
              Continuar comprando
            </Link>
          </aside>
        </div>
      </section>

      {/* Barra fixa de checkout no mobile/tablet */}
      <div
        data-ella-avoid
        className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 border-t border-[var(--store-border)] bg-white/95 backdrop-blur md:bottom-0 lg:hidden"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.5rem)" }}
      >
        <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-3 py-3 sm:px-4">
          <div className="min-w-0 flex-1 basis-40">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--store-text-muted)]">
              Total ({count} {count === 1 ? "item" : "itens"})
            </p>
            <p className="truncate text-lg font-extrabold text-[var(--store-primary)]">
              {money(totalWithDiscount)}
              {discount > 0 && showPrices ? (
                <span className="ml-2 align-middle text-xs font-semibold text-emerald-600">
                  cupom -{brl(discount)}
                </span>
              ) : null}
            </p>
          </div>
          <a
            href="#checkout"
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[var(--store-radius-md)] bg-[var(--store-primary)] px-5 text-sm font-extrabold uppercase tracking-wide text-white shadow-[var(--store-shadow-md)] active:scale-[0.98]"
          >
            Finalizar na loja
          </a>
        </div>
      </div>
    </StoreShell>
  );
}
