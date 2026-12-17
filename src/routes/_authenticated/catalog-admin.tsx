import { useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  LoaderCircle,
  Plus,
  Pencil,
  Search,
  Star,
  X,
  Repeat,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { STORE_CATEGORIES, normalizeStoreCategory } from "@/components/storefront/tokens";
import { SmartImage } from "@/components/storefront/SmartImage";
import { resolveProductFallbackImage } from "@/components/storefront/productImages";
import { FinanceAreaTabs } from "@/components/finance/AreaTabs";
import { catalogSlug, missingCatalogItems } from "@/lib/catalog-seed";
import { loadFinanceConfig, saveFinanceConfig, type FinanceConfig } from "@/lib/finance-store";
import { brl } from "@/lib/format";
import { cn } from "@/lib/utils";
import { confirmAction } from "@/components/confirm-dialog";

export const Route = createFileRoute("/_authenticated/catalog-admin")({
  component: CatalogAdminPage,
});
type Product = {
  id: string;
  name: string;
  category: string | null;
  base_price: number | string;
  short_description: string | null;
  image_url: string | null;
  active: boolean;
  slug: string | null;
  billing_type?: string;
  unit?: string | null;
};
const SUPPORTED_PRODUCT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const empty = {
  name: "",
  category: "Cartões",
  base_price: "",
  short_description: "",
  image_url: "",
  active: true,
  billing_type: "avulso" as "avulso" | "assinatura_mensal",
  price_on_request: false,
  track_stock: false,
  stock_quantity: "",
  cost_price: "",
};

interface InventoryRow {
  id: string;
  service_id: string | null;
  current_quantity: number;
  cost_price: number;
}

function inventoryTable() {
  return (
    supabase as unknown as {
      from: (table: string) => {
        select: (columns: string) => PromiseLike<{
          data: InventoryRow[] | null;
          error: { message: string } | null;
        }>;
        insert: (values: Record<string, unknown>) => PromiseLike<{
          error: { message: string } | null;
        }>;
        update: (values: Record<string, unknown>) => {
          eq: (
            column: string,
            value: string,
          ) => PromiseLike<{
            error: { message: string } | null;
          }>;
        };
      };
    }
  ).from("inventory_items");
}
const input =
  "mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-[#080C1F] px-3 text-white outline-none focus:border-cyan-300";
function CatalogAdminPage() {
  const { isAdmin, loading: authLoading } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState(empty);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const {
    data: products = [],
    isLoading,
    error,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ["admin-services"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select(
          "id,name,category,base_price,short_description,image_url,active,slug,billing_type,unit",
        )
        .order("name");
      if (error) throw error;
      return (data ?? []) as Product[];
    },
  });
  const { data: inventory = [] } = useQuery({
    queryKey: ["catalog_inventory"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await inventoryTable().select(
        "id, service_id, current_quantity, cost_price",
      );
      if (error) return [];
      return data ?? [];
    },
  });
  const { data: financeConfig } = useQuery({
    queryKey: ["finance_config"],
    enabled: isAdmin,
    queryFn: loadFinanceConfig,
  });
  const inventoryByService = new Map(
    inventory.filter((row) => row.service_id).map((row) => [row.service_id as string, row]),
  );
  const favoriteIds = financeConfig?.favorites ?? [];
  const missingSeed = missingCatalogItems(products.map((product) => product.name));
  const visibleProducts = products.filter((product) => {
    const term = search.trim().toLowerCase();
    return (
      !term ||
      product.name.toLowerCase().includes(term) ||
      (product.category ?? "").toLowerCase().includes(term)
    );
  });

  if (authLoading || isLoading)
    return (
      <Frame>
        <p>Carregando catálogo…</p>
      </Frame>
    );
  if (!isAdmin)
    return (
      <Frame>
        <h1 className="text-xl font-bold">Acesso restrito</h1>
        <p className="mt-2 text-slate-300">Esta tela exige a função de administrador.</p>
      </Frame>
    );
  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    const name = form.name.trim(),
      category = normalizeStoreCategory(form.category),
      description = form.short_description.trim(),
      price = Number(form.base_price);
    if (!name || !category || !description) {
      setMessage("Preencha nome, categoria e descrição.");
      return;
    }
    if (!form.price_on_request && (!Number.isFinite(price) || price <= 0)) {
      setMessage("Informe um preço válido maior que zero ou marque sob consulta.");
      return;
    }
    if (form.image_url.trim()) {
      try {
        const url = new URL(form.image_url.trim());
        if (!["http:", "https:"].includes(url.protocol)) throw new Error("protocol");
      } catch {
        setMessage("Informe uma URL de imagem válida usando https:// ou http://.");
        return;
      }
    }
    if (
      file &&
      (!SUPPORTED_PRODUCT_IMAGE_TYPES.includes(file.type) || file.size > 5 * 1024 * 1024)
    ) {
      setMessage("A foto precisa ser uma imagem de até 5 MB.");
      return;
    }
    setBusy(true);
    try {
      let imageUrl = form.image_url.trim();
      if (file) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = "products/" + crypto.randomUUID() + "." + ext;
        const { error } = await supabase.storage
          .from("company-assets")
          .upload(path, file, { upsert: false, contentType: file.type });
        if (error) {
          setMessage("Upload indisponível agora. Tente de novo em instantes.");
          return;
        }
        imageUrl = supabase.storage.from("company-assets").getPublicUrl(path).data.publicUrl;
      }
      const slug = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      if (!slug) {
        setMessage("O nome precisa ter letras ou números para gerar o endereço do produto.");
        return;
      }
      const slugTaken = products.some(
        (product) => product.slug === slug && product.id !== editingId,
      );
      if (slugTaken) {
        setMessage(
          `Já existe um produto com o endereço “${slug}”. Mude o nome um pouco ou edite o produto existente.`,
        );
        return;
      }
      const recurring = form.billing_type === "assinatura_mensal";
      const payload = {
        name,
        slug,
        category,
        base_price: form.price_on_request ? 0 : price,
        short_description: description,
        image_url: imageUrl || null,
        active: form.active,
        billing_type: form.billing_type,
        unit: recurring ? "mês" : "un",
      };
      const result = editingId
        ? await supabase.from("services").update(payload).eq("id", editingId).select("id").single()
        : await supabase.from("services").insert(payload).select("id").single();
      if (!result.error && result.data && (form.track_stock || form.cost_price)) {
        const stockPayload = {
          service_id: result.data.id,
          name,
          unit: "un",
          current_quantity: Math.max(0, Math.round(Number(form.stock_quantity) || 0)),
          min_quantity: 0,
          cost_price: Math.max(0, Number(String(form.cost_price).replace(",", ".")) || 0),
          active: true,
        };
        const existingStock = inventoryByService.get(result.data.id);
        const stockResult = existingStock
          ? await inventoryTable().update(stockPayload).eq("id", existingStock.id)
          : await inventoryTable().insert(stockPayload);
        if (stockResult.error) {
          setMessage(
            "Produto salvo, mas o estoque/custo não salvou. Abra o produto e tente de novo.",
          );
        }
      }
      if (result.error) {
        const code = (result.error as { code?: string }).code;
        if (code === "23505") {
          setMessage(
            "Já existe um produto com esse nome/endereço. Edite o existente ou mude o nome.",
          );
          return;
        }
        setMessage(
          editingId
            ? "Não foi possível salvar as alterações agora. Tente de novo em instantes."
            : "Não foi possível cadastrar agora. Tente de novo em instantes.",
        );
        return;
      }
      setForm(empty);
      setFile(null);
      setEditingId(null);
      await qc.invalidateQueries({ queryKey: ["admin-services"] });
      await qc.invalidateQueries({ queryKey: ["store-catalog"] });
      await qc.invalidateQueries({ queryKey: ["quote-products"] });
      await qc.invalidateQueries({ queryKey: ["pdv_services"] });
      await qc.invalidateQueries({ queryKey: ["catalog_inventory"] });
      setMessage(editingId ? "Produto atualizado no catálogo." : "Produto cadastrado no catálogo.");
    } catch {
      setMessage("Não consegui salvar agora. Confira a conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }
  function editProduct(p: Product) {
    setEditingId(p.id);
    setForm({
      name: p.name,
      category: p.category || "Cartões",
      base_price: String(p.base_price ?? ""),
      short_description: p.short_description || "",
      image_url: p.image_url || "",
      active: p.active,
      billing_type:
        p.billing_type === "assinatura_mensal" || p.billing_type === "mensal"
          ? "assinatura_mensal"
          : "avulso",
      price_on_request: Number(p.base_price || 0) <= 0,
      track_stock: inventoryByService.has(p.id),
      stock_quantity: inventoryByService.has(p.id)
        ? String(inventoryByService.get(p.id)?.current_quantity ?? "")
        : "",
      cost_price: inventoryByService.has(p.id)
        ? String(inventoryByService.get(p.id)?.cost_price ?? "")
        : "",
    });
    setFile(null);
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function cancelEdit() {
    setEditingId(null);
    setForm(empty);
    setFile(null);
    setMessage("");
  }
  async function toggle(p: Product) {
    const { error } = await supabase.from("services").update({ active: !p.active }).eq("id", p.id);
    if (error) {
      setMessage("Não foi possível atualizar o produto.");
      return;
    }
    await qc.invalidateQueries({ queryKey: ["admin-services"] });
    await qc.invalidateQueries({ queryKey: ["store-catalog"] });
    await qc.invalidateQueries({ queryKey: ["quote-products"] });
    await qc.invalidateQueries({ queryKey: ["pdv_services"] });
  }

  async function toggleFavorite(product: Product) {
    if (!financeConfig) {
      setMessage(
        "Configurações ainda não carregadas — favorito não salvo para não apagar metas/favoritos.",
      );
      return;
    }
    const current: FinanceConfig = financeConfig;
    const favorites = current.favorites.includes(product.id)
      ? current.favorites.filter((id) => id !== product.id)
      : [...current.favorites, product.id];
    try {
      await saveFinanceConfig({ ...current, favorites });
      await qc.invalidateQueries({ queryKey: ["finance_config"] });
    } catch {
      setMessage("Não consegui salvar o favorito.");
    }
  }

  async function savePrice(product: Product) {
    const raw = priceDraft[product.id];
    if (raw == null) return;
    const price = Number(raw.replace(",", "."));
    if (!Number.isFinite(price) || price < 0) {
      setMessage("Preço inválido. Use 0 para sob consulta.");
      return;
    }
    const { error } = await supabase
      .from("services")
      .update({ base_price: price })
      .eq("id", product.id);
    if (error) {
      setMessage("Não consegui salvar o preço agora. Tente de novo em instantes.");
      return;
    }
    setMessage(
      price === 0
        ? `${product.name} agora é sob consulta (PDV pede o valor na venda).`
        : `Preço de ${product.name} atualizado para ${brl(price)}.`,
    );
    await qc.invalidateQueries({ queryKey: ["admin-services"] });
    await qc.invalidateQueries({ queryKey: ["pdv_services"] });
    await qc.invalidateQueries({ queryKey: ["store-catalog"] });
  }

  async function importSeedCatalog() {
    if (!missingSeed.length) {
      setMessage("Os 42 itens da Decode já estão no catálogo. Nada foi alterado.");
      return;
    }
    if (
      !(await confirmAction(
        `Importar ${missingSeed.length} item(ns) que faltam do catálogo da Decode? Preços e itens existentes não são alterados.`,
        "Importar",
      ))
    ) {
      return;
    }
    setImporting(true);
    try {
      const { error } = await supabase.from("services").insert(
        missingSeed.map((item) => ({
          name: item.name,
          slug: catalogSlug(item.name),
          category: item.category,
          short_description: item.description,
          description: item.description,
          base_price: item.price ?? 0,
          unit: "un",
          active: !item.hidden,
          billing_type: "avulso",
        })),
      );
      if (error) {
        setMessage("Não consegui importar o catálogo agora. Tente de novo em instantes.");
        return;
      }
      setMessage(
        `${missingSeed.length} item(ns) importado(s). Cobertura de eventos entrou oculta; sob consulta pede valor no PDV.`,
      );
      await qc.invalidateQueries({ queryKey: ["admin-services"] });
      await qc.invalidateQueries({ queryKey: ["pdv_services"] });
      await qc.invalidateQueries({ queryKey: ["store-catalog"] });
    } catch {
      setMessage("Não consegui importar o catálogo agora. Tente de novo em instantes.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <Frame>
      <FinanceAreaTabs />
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-300">
          Painel administrativo
        </p>
        <h1 className="mt-2 text-3xl font-black">Produtos do catálogo</h1>
        <p className="mt-2 text-slate-300">
          Cadastre nome, foto, preço e descrição sem escrever no chat.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={importing}
            onClick={() => void importSeedCatalog()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-black text-[#080C1F] disabled:opacity-60"
          >
            {importing ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Importar catálogo Decode (42 itens)
          </button>
          <span className="text-sm text-slate-300">
            {missingSeed.length
              ? `${missingSeed.length} item(ns) ainda faltam; existentes não são alterados.`
              : "Os 42 itens já estão no catálogo."}
          </span>
        </div>
      </div>
      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-400/10 p-3 text-sm text-amber-100"
        >
          <span>Não consegui carregar o catálogo. A lista abaixo pode estar incompleta.</span>
          <button
            type="button"
            onClick={() => void refetchProducts()}
            className="min-h-11 shrink-0 rounded-lg border border-amber-200/40 px-3 font-black"
          >
            Tentar de novo
          </button>
        </div>
      )}
      <form
        onSubmit={save}
        className="mb-8 grid gap-4 rounded-2xl border border-white/10 bg-white/[.04] p-5 md:grid-cols-2"
      >
        <label className="text-sm font-semibold">
          Nome
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className={input}
          />
        </label>
        <label className="text-sm font-semibold">
          Categoria
          <input
            required
            list="decode-product-categories"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className={input}
            placeholder="Escolha ou digite uma categoria"
          />
          <datalist id="decode-product-categories">
            {STORE_CATEGORIES.filter((c) => c.slug !== "todos").map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </datalist>
          <span className="mt-1 block text-xs font-normal text-slate-400">
            Você pode escolher uma categoria existente ou digitar uma nova.
          </span>
        </label>
        <label className="text-sm font-semibold">
          Preço base (R$)
          <input
            type="number"
            min="0"
            step="0.01"
            disabled={form.price_on_request}
            value={form.price_on_request ? "" : form.base_price}
            onChange={(e) => setForm({ ...form, base_price: e.target.value })}
            className={input + " disabled:opacity-50"}
            placeholder={form.price_on_request ? "Sob consulta" : "0,00"}
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm">
          <span>
            Sob consulta
            <span className="block text-xs font-normal text-slate-400">
              Sem preço fixo: o PDV pede o valor na hora da venda.
            </span>
          </span>
          <input
            type="checkbox"
            checked={form.price_on_request}
            onChange={(e) => setForm({ ...form, price_on_request: e.target.checked })}
            className="h-4 w-4 accent-cyan-400"
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm">
          <span>
            Controlar estoque
            <span className="block text-xs font-normal text-slate-400">
              Opcional; serviços e digitais normalmente não usam.
            </span>
          </span>
          <input
            type="checkbox"
            checked={form.track_stock}
            onChange={(e) => setForm({ ...form, track_stock: e.target.checked })}
            className="h-4 w-4 accent-cyan-400"
          />
        </label>
        {form.track_stock && (
          <label className="text-sm font-semibold">
            Quantidade em estoque
            <input
              type="number"
              min="0"
              step="1"
              value={form.stock_quantity}
              onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })}
              className={input}
            />
          </label>
        )}
        <label className="text-sm font-semibold">
          Custo unitário (R$, opcional)
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.cost_price}
            onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
            className={input}
            placeholder="Para lucro por produto"
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 text-sm md:col-span-2">
          <span className="flex items-center gap-2">
            <Repeat className="h-4 w-4 text-cyan-300" /> Assinatura recorrente mensal
          </span>
          <input
            type="checkbox"
            checked={form.billing_type === "assinatura_mensal"}
            onChange={(e) =>
              setForm({ ...form, billing_type: e.target.checked ? "assinatura_mensal" : "avulso" })
            }
            className="h-4 w-4 accent-cyan-400"
          />
        </label>
        <label className="text-sm font-semibold">
          URL da foto
          <input
            type="url"
            value={form.image_url}
            onChange={(e) => setForm({ ...form, image_url: e.target.value })}
            className={input}
            placeholder="https://…"
          />
        </label>
        <label className="text-sm font-semibold md:col-span-2">
          Descrição
          <textarea
            required
            value={form.short_description}
            onChange={(e) => setForm({ ...form, short_description: e.target.value })}
            className={input + " min-h-24 py-3"}
          />
        </label>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/20 p-3 text-sm md:col-span-2">
          <ImagePlus className="h-5 w-5 text-cyan-300" />
          <span>{file ? file.name : "Escolher foto do produto (máx. 5 MB)"}</span>
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.svg"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (
                f &&
                (!SUPPORTED_PRODUCT_IMAGE_TYPES.includes(f.type) || f.size > 5 * 1024 * 1024)
              ) {
                setMessage("Escolha uma imagem de até 5 MB.");
                return;
              }
              setFile(f);
            }}
          />
        </label>
        <div className="flex flex-wrap gap-3 md:col-span-2">
          <button
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#087CF0] to-[#7138F5] px-4 font-bold disabled:opacity-60"
          >
            {busy ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : editingId ? (
              <Pencil className="h-4 w-4" />
            ) : (
              <Plus className="h-4 w-4" />
            )}{" "}
            {editingId ? "Salvar alterações" : "Cadastrar produto"}
          </button>
          {editingId && (
            <button
              type="button"
              disabled={busy}
              onClick={cancelEdit}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 font-bold"
            >
              <X className="h-4 w-4" /> Cancelar edição
            </button>
          )}
        </div>
        {message && (
          <p role="status" className="text-sm text-cyan-200 md:col-span-2">
            {message}
          </p>
        )}
      </form>
      <section className="overflow-hidden rounded-2xl border border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4">
          <h2 className="font-bold">Produtos cadastrados ({products.length})</h2>
          <label className="relative w-full min-w-0 sm:w-auto">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome ou categoria…"
              className="min-h-11 w-full rounded-xl border border-white/15 bg-[#080C1F] pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-300 sm:w-64"
            />
          </label>
        </div>
        <div className="divide-y divide-white/10">
          {visibleProducts.map((p) => (
            <article key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/5">
                <SmartImage
                  src={p.image_url}
                  fallbackSrc={resolveProductFallbackImage(p.category)}
                  alt={p.name}
                  className="h-full w-full"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-semibold">
                  {p.name}
                  {!p.active && (
                    <span className="ml-2 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-black uppercase text-amber-200">
                      Oculto
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-400">
                  {p.category || "Sem categoria"} ·{" "}
                  {Number(p.base_price || 0) > 0 ? brl(Number(p.base_price)) : "Sob consulta"}
                  {p.billing_type === "assinatura_mensal" || p.billing_type === "mensal"
                    ? " /mês"
                    : ""}
                  {inventoryByService.has(p.id)
                    ? ` · Estoque ${inventoryByService.get(p.id)?.current_quantity ?? 0}`
                    : ""}
                  {inventoryByService.get(p.id)?.cost_price
                    ? ` · Custo ${brl(Number(inventoryByService.get(p.id)?.cost_price))}`
                    : ""}
                </p>
                <label className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-300">
                  Preço
                  <input
                    inputMode="decimal"
                    className="min-h-11 w-28 rounded-lg border border-white/15 bg-[#080C1F] px-2 text-right text-white outline-none focus:border-cyan-300"
                    value={priceDraft[p.id] ?? String(p.base_price ?? 0)}
                    onChange={(e) => setPriceDraft({ ...priceDraft, [p.id]: e.target.value })}
                    aria-label={`Preço de ${p.name} (0 = sob consulta)`}
                  />
                  <button
                    type="button"
                    onClick={() => void savePrice(p)}
                    className="min-h-11 rounded-lg bg-white px-3 font-black text-[#080C1F]"
                  >
                    Salvar
                  </button>
                </label>
              </div>
              <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
                <button
                  type="button"
                  onClick={() => void toggleFavorite(p)}
                  aria-label={
                    favoriteIds.includes(p.id) ? `Desfavoritar ${p.name}` : `Favoritar ${p.name}`
                  }
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold"
                >
                  <Star
                    className={cn(
                      "h-3.5 w-3.5",
                      favoriteIds.includes(p.id) && "fill-amber-300 text-amber-300",
                    )}
                  />
                  Favorito
                </button>
                <button
                  type="button"
                  onClick={() => editProduct(p)}
                  aria-label={"Editar " + p.name}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold"
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </button>
                <button
                  type="button"
                  onClick={() => void toggle(p)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold"
                >
                  {p.active ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {p.active ? "Ocultar" : "Reativar"}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </Frame>
  );
}
function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#080C1F] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">{children}</div>
    </main>
  );
}
