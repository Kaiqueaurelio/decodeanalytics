import { useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ImagePlus, LoaderCircle, Plus, Pencil, X, Repeat } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { STORE_CATEGORIES, normalizeStoreCategory } from "@/components/storefront/tokens";
import { SmartImage } from "@/components/storefront/SmartImage";
import { resolveProductFallbackImage } from "@/components/storefront/productImages";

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
};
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
  const {
    data: products = [],
    isLoading,
    error,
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
    if (!Number.isFinite(price) || price <= 0) {
      setMessage("Informe um preço válido maior que zero.");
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
    let imageUrl = form.image_url.trim();
    if (file) {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = "products/" + crypto.randomUUID() + "." + ext;
      const { error } = await supabase.storage
        .from("company-assets")
        .upload(path, file, { upsert: false, contentType: file.type });
      if (error) {
        setBusy(false);
        setMessage(
          "Upload indisponível: confirme o bucket company-assets e as permissões de armazenamento.",
        );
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
    const recurring = form.billing_type === "assinatura_mensal";
    const payload = {
      name,
      slug,
      category,
      base_price: price,
      short_description: description,
      image_url: imageUrl || null,
      active: form.active,
      billing_type: form.billing_type,
      unit: recurring ? "mês" : "un",
    };
    const result = editingId
      ? await supabase.from("services").update(payload).eq("id", editingId)
      : await supabase.from("services").insert(payload);
    setBusy(false);
    if (result.error) {
      setMessage(
        editingId
          ? "Não foi possível salvar as alterações. Verifique as permissões da tabela services."
          : "Não foi possível cadastrar. Verifique as permissões da tabela services.",
      );
      return;
    }
    setForm(empty);
    setFile(null);
    setEditingId(null);
    await qc.invalidateQueries({ queryKey: ["admin-services"] });
    await qc.invalidateQueries({ queryKey: ["store-catalog"] });
    await qc.invalidateQueries({ queryKey: ["quote-products"] });
    setMessage(editingId ? "Produto atualizado no catálogo." : "Produto cadastrado no catálogo.");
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
  }
  return (
    <Frame>
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-300">
          Painel administrativo
        </p>
        <h1 className="mt-2 text-3xl font-black">Produtos do catálogo</h1>
        <p className="mt-2 text-slate-300">
          Cadastre nome, foto, preço e descrição sem escrever no chat.
        </p>
      </div>
      {error && (
        <p className="mb-4 rounded-xl bg-amber-400/10 p-3 text-sm text-amber-100">
          Não foi possível carregar a tabela services.
        </p>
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
            required
            type="number"
            min="0.01"
            step="0.01"
            value={form.base_price}
            onChange={(e) => setForm({ ...form, base_price: e.target.value })}
            className={input}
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
        <div className="border-b border-white/10 p-4">
          <h2 className="font-bold">Produtos cadastrados ({products.length})</h2>
        </div>
        <div className="divide-y divide-white/10">
          {products.map((p) => (
            <article key={p.id} className="flex items-center gap-3 p-4">
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/5">
                <SmartImage
                  src={p.image_url}
                  fallbackSrc={resolveProductFallbackImage(p.category)}
                  alt={p.name}
                  className="h-full w-full"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-semibold">{p.name}</h3>
                <p className="text-xs text-slate-400">
                  {p.category || "Sem categoria"} · R${" "}
                  {Number(p.base_price || 0)
                    .toFixed(2)
                    .replace(".", ",")}
                  {p.billing_type === "assinatura_mensal" || p.billing_type === "mensal"
                    ? " /mês"
                    : " /avulso"}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => editProduct(p)}
                  aria-label={"Editar " + p.name}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold"
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </button>
                <button
                  type="button"
                  onClick={() => void toggle(p)}
                  className="min-h-10 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold"
                >
                  {p.active ? "Desativar" : "Ativar"}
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
