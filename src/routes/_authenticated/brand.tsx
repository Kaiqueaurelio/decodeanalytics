import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoaderCircle, Palette, Save } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated/brand")({ component: BrandSettingsPage });
type Brand = {
  id?: string;
  name: string;
  logo_url: string;
  whatsapp: string;
  address: string;
  brand_background: string;
  brand_primary: string;
  brand_secondary: string;
  brand_accent: string;
};
const defaults: Brand = {
  name: "Decode Analytics",
  logo_url: "/brand/decode-logo.png",
  whatsapp: "5511939222885",
  address: "Estrada do Cabreúva, 703 — Vila Santa Lúcia, Carapicuíba — SP, CEP 06321-001",
  brand_background: "#0B1026",
  brand_primary: "#22D3EE",
  brand_secondary: "#087CF0",
  brand_accent: "#7138F5",
};
const colors: {
  key: keyof Pick<Brand, "brand_background" | "brand_primary" | "brand_secondary" | "brand_accent">;
  label: string;
}[] = [
  { key: "brand_background", label: "Azul petróleo / fundo" },
  { key: "brand_primary", label: "Ciano" },
  { key: "brand_secondary", label: "Azul elétrico" },
  { key: "brand_accent", label: "Roxo" },
];
const input =
  "mt-2 block min-h-11 w-full rounded-xl border border-white/15 bg-[#080C1F] px-3 text-white outline-none focus:border-cyan-300";
function BrandSettingsPage() {
  const { isAdmin, loading: authLoading } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState<Brand>(defaults);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-brand-settings"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_settings")
        .select(
          "id,name,logo_url,whatsapp,address,brand_background,brand_primary,brand_secondary,brand_accent",
        )
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Brand | null;
    },
  });
  useEffect(() => {
    if (data) setForm({ ...defaults, ...data, logo_url: defaults.logo_url });
  }, [data]);
  if (authLoading || isLoading)
    return (
      <Frame>
        <p>Carregando configurações…</p>
      </Frame>
    );
  if (!isAdmin)
    return (
      <Frame>
        <h1 className="text-xl font-bold">Acesso restrito</h1>
        <p className="mt-2 text-slate-300">Esta tela exige a função de administrador.</p>
      </Frame>
    );
  const update = (key: keyof Brand, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice("");
    const payload = {
      name: form.name.trim(),
      logo_url: defaults.logo_url,
      whatsapp: form.whatsapp.replace(/\D/g, ""),
      address: form.address.trim(),
      brand_background: form.brand_background,
      brand_primary: form.brand_primary,
      brand_secondary: form.brand_secondary,
      brand_accent: form.brand_accent,
    };
    const result = form.id
      ? await supabase.from("company_settings").update(payload).eq("id", form.id)
      : await supabase.from("company_settings").insert(payload);
    setSaving(false);
    if (result.error) {
      setNotice(
        "Não foi possível salvar. Confirme a migração brand_settings e as permissões de administrador.",
      );
      return;
    }
    await qc.invalidateQueries({ queryKey: ["company_settings"] });
    await qc.invalidateQueries({ queryKey: ["admin-brand-settings"] });
    setNotice("Configurações salvas.");
  }
  return (
    <Frame>
      <div className="mb-7">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-cyan-300">
          Painel administrativo
        </p>
        <h1 className="mt-2 text-3xl font-black">Identidade da marca</h1>
        <p className="mt-2 text-slate-300">Atualize os dados sem editar o código.</p>
      </div>
      {error && (
        <p className="mb-4 rounded-xl bg-amber-400/10 p-3 text-sm text-amber-100">
          Configurações indisponíveis. A migração de marca pode ainda não ter sido aplicada.
        </p>
      )}
      <form onSubmit={save} className="grid gap-6 lg:grid-cols-[1.2fr_.8fr]">
        <section className="space-y-5 rounded-2xl border border-white/10 bg-white/[.04] p-5">
          <h2 className="text-lg font-bold">Dados públicos</h2>
          <label className="block text-sm font-semibold">
            Nome
            <input
              required
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              className={input}
            />
          </label>
          <div className="rounded-xl bg-black/20 p-3">
            <div className="flex items-center gap-4">
              <img
                src="/brand/decode-logo.png"
                alt="Logo oficial Decode Analytics"
                className="h-16 w-16 rounded-xl object-contain"
              />
              <div>
                <p className="text-sm font-bold">Logo oficial Decode Analytics</p>
                <p className="text-xs text-slate-400">
                  Fixo no site. Logos antigos ou enviados não serão usados.
                </p>
              </div>
            </div>
          </div>
          <label className="block text-sm font-semibold">
            WhatsApp
            <input
              required
              value={form.whatsapp}
              onChange={(e) => update("whatsapp", e.target.value)}
              className={input}
              placeholder="5511999999999"
            />
          </label>
          <label className="block text-sm font-semibold">
            Endereço
            <input
              required
              value={form.address}
              onChange={(e) => update("address", e.target.value)}
              className={input}
            />
          </label>
          <button
            disabled={saving}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-[#087CF0] to-[#7138F5] px-5 font-bold disabled:opacity-60"
          >
            {saving ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}{" "}
            Salvar marca
          </button>
          {notice && (
            <p role="status" className="text-sm text-cyan-200">
              {notice}
            </p>
          )}
        </section>
        <section className="space-y-5 rounded-2xl border border-white/10 bg-white/[.04] p-5">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-cyan-300" />
            <h2 className="text-lg font-bold">Paleta de cores</h2>
          </div>
          {colors.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-3 text-sm font-semibold">
              <input
                type="color"
                value={form[key]}
                onChange={(e) => update(key, e.target.value)}
                className="h-12 w-14 cursor-pointer rounded-lg border border-white/20 bg-transparent p-1"
              />
              <span className="flex-1">
                {label}
                <span className="mt-1 block font-mono text-xs text-slate-400">{form[key]}</span>
              </span>
            </label>
          ))}
          <div
            className="rounded-xl p-5"
            style={{ background: form.brand_background, color: "#fff" }}
          >
            <p
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: form.brand_primary }}
            >
              Prévia da identidade
            </p>
            <p className="mt-2 text-xl font-black">{form.name || "Sua marca"}</p>
            <div className="mt-4 flex gap-2">
              <span
                className="rounded-lg px-3 py-2 text-xs font-bold"
                style={{ background: form.brand_secondary }}
              >
                Ação principal
              </span>
              <span
                className="rounded-lg px-3 py-2 text-xs font-bold"
                style={{ background: form.brand_accent }}
              >
                Destaque
              </span>
            </div>
          </div>
        </section>
      </form>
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
