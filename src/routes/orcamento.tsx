import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Search, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { StoreShell } from "@/components/storefront/StoreShell";
import { useWaLink } from "@/hooks/useCompanyInfo";
import { resolveProductImage } from "@/components/storefront/productImages";
import { CheckoutPanel } from "@/components/storefront/CheckoutPanel";
import { brl } from "@/components/storefront/tokens";

export const Route = createFileRoute("/orcamento")({ component: QuotePage });
function QuotePage() {
  const waLink = useWaLink();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<
    Record<string, { name: string; quantity: number; notes: string; price: number; min: number }>
  >({});
  const {
    data = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["quote-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("id,name,category,short_description,image_url,slug,base_price,min_quantity")
        .eq("active", true)
        .order("name");
      if (error) throw error;
      return (data ?? []).map((p) => ({
        ...p,
        image_url: resolveProductImage(p.image_url, p.category, p.slug),
      }));
    },
  });
  const filtered = useMemo(
    () =>
      data.filter((p) =>
        (p.name + " " + (p.category || "")).toLowerCase().includes(query.toLowerCase()),
      ),
    [data, query],
  );
  const items = Object.entries(selected).filter(([, v]) => v.quantity > 0);
  const message = useMemo(() => {
    const lines = items.map(
      ([, v]) =>
        "• " +
        v.name +
        " — quantidade: " +
        v.quantity +
        (v.notes.trim() ? " — detalhes: " + v.notes.trim() : ""),
    );
    return (
      "Olá! Gostaria de solicitar um orçamento pela Decode Analytics.\n\n" +
      lines.join("\n") +
      "\n\nPor favor, me informem valores, prazos e opções disponíveis."
    );
  }, [items]);
  return (
    <StoreShell>
      <section className="min-h-[65vh] bg-[#080C1F] px-4 py-10 text-white sm:px-8">
        <div className="mx-auto max-w-5xl">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#22D3EE]">
            Atendimento personalizado
          </p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">Solicitar orçamento</h1>
          <p className="mt-3 max-w-2xl text-slate-300">
            Escolha os produtos, informe quantidades e detalhes. O WhatsApp abrirá com a solicitação
            pronta para revisar e enviar.
          </p>
          <label className="mt-6 flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4">
            <Search className="h-5 w-5 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar no catálogo…"
              className="min-h-12 w-full bg-transparent text-white outline-none placeholder:text-slate-500"
            />
          </label>
          {isLoading ? (
            <p className="py-8 text-slate-300">Carregando catálogo…</p>
          ) : error ? (
            <p className="py-8 text-amber-200">
              Não foi possível carregar o catálogo. Tente novamente mais tarde.
            </p>
          ) : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {filtered.map((p) => {
                const item = selected[p.id];
                return (
                  <article
                    key={p.id}
                    className="flex gap-3 rounded-2xl border border-white/10 bg-white/[.03] p-3"
                  >
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-white/5">
                      {p.image_url && (
                        <img src={p.image_url} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-bold">{p.name}</h2>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                        {p.short_description || p.category}
                      </p>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelected((s) => ({
                              ...s,
                              [p.id]: {
                                name: p.name,
                                quantity:
                                  (item?.quantity || 0) <= (p.min_quantity || 1)
                                    ? 0
                                    : (item?.quantity || 0) - 1,
                                notes: item?.notes || "",
                                price: Number(p.base_price || 0),
                                min: p.min_quantity || 1,
                              },
                            }))
                          }
                          className="h-8 w-8 rounded-lg border border-white/15"
                        >
                          −
                        </button>
                        <span className="min-w-5 text-center text-sm">{item?.quantity || 0}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelected((s) => ({
                              ...s,
                              [p.id]: {
                                name: p.name,
                                quantity: item?.quantity
                                  ? item.quantity + 1
                                  : Math.max(p.min_quantity || 1, 1),
                                notes: item?.notes || "",
                                price: Number(p.base_price || 0),
                                min: p.min_quantity || 1,
                              },
                            }))
                          }
                          className="h-8 w-8 rounded-lg border border-white/15"
                        >
                          +
                        </button>
                        <span className="text-xs text-slate-400">
                          un. ·{" "}
                          {Number(p.base_price) > 0 ? brl(Number(p.base_price)) : "sob consulta"}
                          {(p.min_quantity ?? 1) > 1 ? ` · mínimo ${p.min_quantity}` : ""}
                        </span>
                      </div>
                      {item && item.quantity > 0 && (
                        <input
                          value={item.notes}
                          onChange={(e) =>
                            setSelected((s) => ({
                              ...s,
                              [p.id]: { ...item, notes: e.target.value },
                            }))
                          }
                          placeholder="Tamanho, material, detalhes…"
                          className="mt-2 min-h-9 w-full rounded-lg border border-white/10 bg-black/20 px-2 text-xs outline-none focus:border-cyan-300"
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {items.length > 0 && (
            <div className="sticky bottom-3 mt-6 rounded-2xl border border-cyan-300/25 bg-[#0B1026]/95 p-4 shadow-2xl backdrop-blur">
              <p className="text-sm font-bold">
                {items.length} tipo(s) de produto ·{" "}
                {items.reduce((sum, [, v]) => sum + v.quantity, 0)} unidade(s)
              </p>
              <p className="mt-1 text-sm text-slate-300">
                Total estimado:{" "}
                <strong className="text-white">
                  {brl(items.reduce((sum, [, v]) => sum + v.price * v.quantity, 0))}
                </strong>{" "}
                (itens sob consulta fecham pelo WhatsApp)
              </p>
              <div className="mt-3 text-left [&_*]:text-left">
                <CheckoutPanel
                  items={items
                    .filter(([, v]) => v.price > 0)
                    .map(([id, v]) => ({ id, name: v.name, quantity: v.quantity, price: v.price }))}
                  whatsappMessage={message}
                />
              </div>
              <a
                href={waLink(message)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#087CF0] to-[#7138F5] px-4 font-bold text-white"
              >
                <MessageCircle className="h-5 w-5" /> Enviar orçamento pelo WhatsApp{" "}
                <Send className="h-4 w-4" />
              </a>
            </div>
          )}
          {items.length === 0 && (
            <p className="mt-5 text-sm text-slate-400">
              Selecione ao menos um produto para montar a solicitação.
            </p>
          )}
          <Link
            to="/produtos"
            className="mt-5 inline-flex min-h-10 items-center text-sm font-semibold text-cyan-300"
          >
            Ver catálogo completo →
          </Link>
        </div>
      </section>
    </StoreShell>
  );
}
