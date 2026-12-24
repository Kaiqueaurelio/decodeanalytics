import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { DEFAULT_COMPANY_DOCUMENT } from "@/lib/format";
import type { Tables } from "@/integrations/supabase/types";
import { useActionGuard } from "@/lib/use-action-guard";
import { PinSettings } from "@/components/PinLock";

// `default_deadline_days` holds the raw input string while editing.
type CompanySettingsForm = Omit<Partial<Tables<"company_settings">>, "default_deadline_days"> & {
  default_deadline_days?: number | string | null;
  christmas_mode?: boolean | null;
};

const DEFAULT_DOCUMENT = DEFAULT_COMPANY_DOCUMENT;

export const Route = createFileRoute("/_authenticated/settings")({ component: Page });

function Page() {
  const qc = useQueryClient();
  const { run: runGuarded, isBusy } = useActionGuard();
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["company_settings"],
    queryFn: async () => {
      // Singleton: se houver duplicados antigos, vale a linha mais recente
      // (updated_at é mantido pelo trigger da migration 20261216235600).
      const { data, error } = await supabase
        .from("company_settings")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [form, setForm] = useState<CompanySettingsForm>({});
  const [saveStatus, setSaveStatus] = useState<{ ok: boolean; message: string } | null>(null);
  // Inicializa o formulário uma vez por registro: refetch em segundo plano
  // (foco da janela, invalidação) NÃO pode apagar o que está sendo digitado
  // — era assim que a chave Pix sumia antes de salvar.
  const initializedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (data && initializedIdRef.current !== data.id) {
      initializedIdRef.current = data.id;
      setForm({ ...data, document: data.document?.trim() || DEFAULT_DOCUMENT });
    }
  }, [data]);

  async function save() {
    setSaveStatus(null);
    try {
      await runGuarded("save-settings", saveInner);
    } catch (err) {
      // Nunca falhar em silêncio: erro inesperado aparece na tela e no toast.
      const message =
        err instanceof Error ? err.message : "Erro inesperado ao salvar as configurações.";
      setSaveStatus({ ok: false, message: `Não foi possível salvar: ${message}` });
      toast.error(`Não foi possível salvar: ${message}`);
    }
  }

  async function savePixKey() {
    setSaveStatus(null);
    try {
      await runGuarded("save-pix-key", async () => {
        if (!form.id) {
          return failSave("As configurações ainda não foram carregadas. Aguarde e tente de novo.");
        }
        const pixKey = form.pix_key?.trim() || null;
        // Update isolado só da chave Pix: nenhum outro campo pode derrubar
        // este salvamento, e a linha retornada confirma a gravação.
        const { data: rows, error } = await supabase
          .from("company_settings")
          .update({ pix_key: pixKey } as never)
          .eq("id", form.id)
          .select("id, pix_key");
        if (error) return failSave(`A chave PIX não foi salva: ${error.message}`);
        if (!rows?.length) {
          return failSave(
            "A chave PIX não foi salva: nenhuma configuração foi atualizada (sem permissão ou registro não encontrado).",
          );
        }
        const saved = (rows[0] as { pix_key?: string | null }).pix_key?.trim() || null;
        if (saved !== pixKey) {
          return failSave("A chave PIX não foi confirmada no banco. Confira e salve novamente.");
        }
        setSaveStatus({
          ok: true,
          message: pixKey
            ? "Chave PIX gravada e confirmada no banco."
            : "Chave PIX removida das configurações.",
        });
        toast.success("Chave PIX salva");
        qc.invalidateQueries({ queryKey: ["company_settings"] });
        qc.invalidateQueries({ queryKey: ["company_settings", "public"] });
        qc.invalidateQueries({ queryKey: ["company-settings-pix-billing"] });
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro inesperado ao salvar a chave PIX.";
      setSaveStatus({ ok: false, message: `A chave PIX não foi salva: ${message}` });
      toast.error(`A chave PIX não foi salva: ${message}`);
    }
  }

  async function saveSignature(signature: string | null) {
    if (!form.id) return failSave("As configurações ainda não foram carregadas.");
    const { data: rows, error } = await supabase
      .from("company_settings")
      .update({ executor_signature: signature })
      .eq("id", form.id)
      .select("id");
    if (error) return failSave(`Assinatura não salva: ${error.message}`);
    if (!rows?.length) return failSave("Assinatura não salva: nenhuma configuração atualizada.");
    setForm((f) => ({ ...f, executor_signature: signature }));
    toast.success(signature ? "Assinatura do executor salva" : "Assinatura removida");
    qc.invalidateQueries({ queryKey: ["company_settings"] });
  }

  function onSignatureFile(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type))
      return toast.error("Envie a assinatura em PNG, JPG ou WebP (PNG sem fundo é o ideal).");
    if (file.size > 512 * 1024) return toast.error("Assinatura muito grande: máximo 512 KB.");
    const reader = new FileReader();
    reader.onload = () => void saveSignature(String(reader.result));
    reader.onerror = () => toast.error("Não foi possível ler o arquivo da assinatura.");
    reader.readAsDataURL(file);
  }

  function failSave(message: string) {
    setSaveStatus({ ok: false, message });
    return toast.error(message);
  }

  async function saveInner() {
    if (!form.id) {
      return failSave("As configurações ainda não foram carregadas. Aguarde e tente de novo.");
    }
    const pixKey = form.pix_key?.trim() || null;
    const values: Record<string, unknown> = {
      name: form.name,
      whatsapp: form.whatsapp,
      instagram: form.instagram,
      address: form.address,
      document: form.document?.trim() || DEFAULT_DOCUMENT,
      logo_url: "/brand/decode-logo.png",
      default_quote_text: form.default_quote_text,
      default_order_text: form.default_order_text,
      default_deadline_days: Number(form.default_deadline_days) || 3,
      show_prices: form.show_prices !== false,
      christmas_mode: form.christmas_mode !== false,
      hero_title: form.hero_title,
      hero_subtitle: form.hero_subtitle,
      hero_cta_primary: form.hero_cta_primary,
      hero_cta_secondary: form.hero_cta_secondary,
      bento_kicker: form.bento_kicker,
      bento_title: form.bento_title,
      bento_description: form.bento_description,
      how_it_works_title: form.how_it_works_title,
      contact_title: form.contact_title,
      contact_description: form.contact_description,
      pix_key: pixKey,
    };
    type UpdateResult = {
      data: { id: string; pix_key?: string | null }[] | null;
      error: { message: string; code?: string } | null;
    };
    // Nunca extrair .update do builder: o supabase-js usa `this`
    // (cloneRequestState) e método solto quebra com "Cannot read
    // properties of undefined". Chamar sempre no builder fresco.
    type SettingsTable = {
      update: (values: Record<string, unknown>) => {
        eq: (
          column: string,
          value: string,
        ) => { select: (columns: string) => PromiseLike<UpdateResult> };
      };
    };
    const runUpdate = (payload: Record<string, unknown>, columns: string) =>
      (supabase.from("company_settings") as unknown as SettingsTable)
        .update(payload)
        .eq("id", form.id ?? "")
        .select(columns);

    // Confirma a linha retornada: update sem linha (RLS/id errado) NÃO é sucesso.
    let result = await runUpdate(values, "id, pix_key");
    const pixColumnMissing =
      result.error != null &&
      result.error.message.includes("pix_key") &&
      (result.error.code === "PGRST204" ||
        result.error.code === "42703" ||
        /column|schema cache/i.test(result.error.message));

    if (pixColumnMissing) {
      // Banco sem a coluna pix_key (migration 20261107050000 não aplicada):
      // salva o restante, mas avisa com erro visível que a chave PIX NÃO
      // foi gravada — nunca anuncia sucesso completo.
      const { pix_key: _pixKey, ...withoutPix } = values;
      result = await runUpdate(withoutPix, "id");
      if (result.error) return failSave(result.error.message);
      if (!result.data?.length) {
        return failSave(
          "Nada foi salvo: nenhuma configuração foi atualizada (sem permissão ou registro não encontrado).",
        );
      }
      qc.invalidateQueries({ queryKey: ["company_settings"] });
      qc.invalidateQueries({ queryKey: ["company_settings", "public"] });
      return failSave(
        "Dados salvos, mas a chave PIX NÃO foi gravada: a coluna pix_key ainda não existe no banco. Aplique a migration 20261107050000 (ou a mais recente de pix_key) no Supabase e salve novamente.",
      );
    }

    if (result.error) return failSave(result.error.message);
    if (!result.data?.length) {
      return failSave(
        "Nada foi salvo: nenhuma configuração foi atualizada (sem permissão ou registro não encontrado).",
      );
    }
    const savedPixKey = result.data[0].pix_key?.trim() || null;
    if (savedPixKey !== pixKey) {
      return failSave(
        "A chave PIX não foi confirmada no banco. Confira a chave e salve novamente.",
      );
    }
    setSaveStatus({
      ok: true,
      message: pixKey
        ? "Configurações salvas. Chave PIX gravada e confirmada no banco."
        : "Configurações salvas.",
    });
    toast.success("Configurações salvas");
    qc.invalidateQueries({ queryKey: ["company_settings"] });
    qc.invalidateQueries({ queryKey: ["company_settings", "public"] });
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Card className="space-y-3 p-6 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Carregando configurações…</p>
        </Card>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Card className="space-y-3 p-6 text-center">
          <h2 className="font-semibold">
            {isError
              ? "Não foi possível carregar as configurações"
              : "Nenhuma configuração da empresa foi encontrada"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {isError
              ? "Verifique sua conexão e tente carregar os dados novamente."
              : "A linha de configurações não existe no banco. Aplique as migrations pendentes e tente novamente — nada é criado automaticamente aqui para não duplicar o registro."}
          </p>
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              {isFetching ? "Carregando..." : "Tentar novamente"}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-4">
      <Card className="p-6 space-y-4">
        <h2 className="font-semibold text-primary">Dados da empresa</h2>
        <div className="grid md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <Label>Nome</Label>
            <Input
              value={form.name ?? ""}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <Label>WhatsApp</Label>
            <Input
              value={form.whatsapp ?? ""}
              onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
            />
          </div>
          <div>
            <Label>Instagram</Label>
            <Input
              value={form.instagram ?? ""}
              onChange={(e) => setForm({ ...form, instagram: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Endereço</Label>
            <Input
              value={form.address ?? ""}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div>
            <Label>CNPJ</Label>
            <Input
              value={form.document ?? DEFAULT_DOCUMENT}
              onChange={(e) => setForm({ ...form, document: e.target.value })}
            />
          </div>
          <div>
            <Label>Prazo padrão (dias)</Label>
            <Input
              type="number"
              value={form.default_deadline_days ?? 3}
              onChange={(e) => setForm({ ...form, default_deadline_days: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Chave PIX para cobranças</Label>
            <Input
              value={form.pix_key ?? ""}
              onChange={(e) => setForm({ ...form, pix_key: e.target.value })}
              placeholder="Informe a chave PIX usada para receber pagamentos"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Esta chave será incluída nas mensagens de cobrança via WhatsApp e no Pix direto.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={savePixKey}
              disabled={isBusy("save-pix-key")}
              className="mt-2 h-11 px-5"
            >
              {isBusy("save-pix-key") ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando chave PIX...
                </>
              ) : (
                "Salvar chave PIX"
              )}
            </Button>
          </div>

          <div className="md:col-span-2 rounded-xl border p-4">
            <Label>Assinatura do executor (OS)</Label>
            <p className="mt-1 text-xs text-muted-foreground">
              Aparece sobre a linha do responsável no PDF da ordem de serviço e do comprovante.
              Fica só no painel da equipe, não vai para a loja pública.
            </p>
            {form.executor_signature ? (
              <img
                src={form.executor_signature}
                alt="Assinatura do executor salva"
                className="mt-3 h-24 max-w-full rounded-lg bg-white object-contain p-2"
              />
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Nenhuma assinatura salva ainda.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="inline-flex h-11 cursor-pointer items-center rounded-md border px-5 text-sm font-medium">
                {form.executor_signature ? "Trocar assinatura" : "Enviar assinatura"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => onSignatureFile(e.target.files?.[0])}
                />
              </label>
              {form.executor_signature ? (
                <Button type="button" variant="outline" className="h-11 px-5" onClick={() => void saveSignature(null)}>
                  Remover
                </Button>
              ) : null}
            </div>
          </div>
          <div className="md:col-span-2">
            <Label>Preços na loja online</Label>
            <label className="mt-1 flex cursor-pointer items-start gap-3 rounded-xl border p-4">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 shrink-0 accent-primary"
                checked={form.show_prices !== false}
                onChange={(e) => setForm({ ...form, show_prices: e.target.checked })}
              />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">Exibir preços na landing page</span>
                <span className="mt-0.5 block text-muted-foreground">
                  Marcado: a vitrine mostra o preço cadastrado de cada item (sem preço continua “Sob
                  consulta”). Desmarcado: oculta todos os valores no site público. Vale ao clicar em
                  Salvar Alterações.
                </span>
              </span>
            </label>
          </div>
          <div className="md:col-span-2">
            <Label>Modo Natal</Label>
            <label className="mt-1 flex cursor-pointer items-start gap-3 rounded-xl border p-4">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-primary"
                checked={form.christmas_mode !== false}
                onChange={(e) => setForm({ ...form, christmas_mode: e.target.checked })} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">Neve, gorro na Ella, cartão e musiquinha 8-bit</span>
                <span className="mt-0.5 block text-muted-foreground">
                  Só aparece de 1 a 26 de dezembro e desliga sozinho depois. Desmarque e clique em
                  Salvar Alterações para desligar na hora.
                </span>
              </span>
            </label>
          </div>
          <div className="md:col-span-2 rounded-xl border p-4">
            <Label>Logo da empresa</Label>
            <div className="mt-3 flex items-center gap-4">
              <img
                src="/brand/decode-logo.png"
                alt="Logo oficial Decode Analytics"
                className="h-20 w-20 rounded-xl bg-black object-contain p-2"
              />
              <p className="text-sm text-muted-foreground">
                Logo oficial Decode Analytics. O aplicativo não permite substituir por imagens
                antigas ou externas.
              </p>
            </div>
          </div>
          <div className="md:col-span-2">
            <Label>Texto padrão do orçamento</Label>
            <Textarea
              value={form.default_quote_text ?? ""}
              onChange={(e) => setForm({ ...form, default_quote_text: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Texto padrão da OS</Label>
            <Textarea
              value={form.default_order_text ?? ""}
              onChange={(e) => setForm({ ...form, default_order_text: e.target.value })}
            />
          </div>
        </div>

        <h2 className="font-semibold text-primary pt-6">Textos da Landing Page</h2>
        <div className="space-y-6">
          <Card className="p-4 bg-muted/30">
            <h3 className="text-sm font-bold uppercase tracking-wider mb-4 opacity-70">
              Seção Hero (Topo)
            </h3>
            <div className="grid gap-4">
              <div>
                <Label>Título Principal (Aceita HTML como &lt;br /&gt;)</Label>
                <Input
                  value={form.hero_title ?? ""}
                  onChange={(e) => setForm({ ...form, hero_title: e.target.value })}
                />
              </div>
              <div>
                <Label>Subtítulo</Label>
                <Textarea
                  value={form.hero_subtitle ?? ""}
                  onChange={(e) => setForm({ ...form, hero_subtitle: e.target.value })}
                />
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <Label>Botão Principal (CTA)</Label>
                  <Input
                    value={form.hero_cta_primary ?? ""}
                    onChange={(e) => setForm({ ...form, hero_cta_primary: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Botão Secundário</Label>
                  <Input
                    value={form.hero_cta_secondary ?? ""}
                    onChange={(e) => setForm({ ...form, hero_cta_secondary: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-muted/30">
            <h3 className="text-sm font-bold uppercase tracking-wider mb-4 opacity-70">
              Seção Mais Pedidos (Bento)
            </h3>
            <div className="grid gap-4">
              <div>
                <Label>Kicker (Texto pequeno acima do título)</Label>
                <Input
                  value={form.bento_kicker ?? ""}
                  onChange={(e) => setForm({ ...form, bento_kicker: e.target.value })}
                />
              </div>
              <div>
                <Label>Título da Seção</Label>
                <Input
                  value={form.bento_title ?? ""}
                  onChange={(e) => setForm({ ...form, bento_title: e.target.value })}
                />
              </div>
              <div>
                <Label>Descrição</Label>
                <Textarea
                  value={form.bento_description ?? ""}
                  onChange={(e) => setForm({ ...form, bento_description: e.target.value })}
                />
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-muted/30">
            <h3 className="text-sm font-bold uppercase tracking-wider mb-4 opacity-70">
              Como Funciona & Contato
            </h3>
            <div className="grid gap-4">
              <div>
                <Label>Título "Como Funciona"</Label>
                <Input
                  value={form.how_it_works_title ?? ""}
                  onChange={(e) => setForm({ ...form, how_it_works_title: e.target.value })}
                />
              </div>
              <div className="border-t pt-4 mt-2">
                <Label>Título Seção de Contato</Label>
                <Input
                  value={form.contact_title ?? ""}
                  onChange={(e) => setForm({ ...form, contact_title: e.target.value })}
                />
              </div>
              <div>
                <Label>Descrição Contato</Label>
                <Textarea
                  value={form.contact_description ?? ""}
                  onChange={(e) => setForm({ ...form, contact_description: e.target.value })}
                />
              </div>
            </div>
          </Card>
        </div>

        {saveStatus && (
          <p
            role="status"
            className={
              saveStatus.ok
                ? "rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
                : "rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
            }
          >
            {saveStatus.message}
          </p>
        )}
        <Button
          onClick={save}
          disabled={isBusy("save-settings")}
          className="w-full md:w-auto h-12 px-8"
        >
          {isBusy("save-settings") ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
            </>
          ) : (
            "Salvar Alterações"
          )}
        </Button>
      </Card>
      <PinSettings />
    </div>
  );
}
