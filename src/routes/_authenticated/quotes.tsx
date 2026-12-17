import { waMeLink } from "@/lib/whatsapp";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, FileText, CheckCircle2, MessageCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { brl, fmtDate, QUOTE_STATUS_LABEL } from "@/lib/format";
import { generateQuotePDF } from "@/lib/pdf";
import { OrderEditor } from "@/components/OrderEditor";
import type { Database, Tables } from "@/integrations/supabase/types";
import { confirmAction } from "@/components/confirm-dialog";

export const Route = createFileRoute("/_authenticated/quotes")({ component: QuotesPage });

type QuoteRow = Tables<"quotes"> & {
  clients: { name: string; whatsapp: string | null } | null;
  quote_items: { description: string; quantity: number }[];
};

type QuoteForm = {
  client_id: string;
  description: string | null;
  discount: number;
  validity_date: string;
  notes: string | null;
  status: Database["public"]["Enums"]["quote_status"];
};

type Item = {
  id?: string;
  description: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  service_id?: string | null;
};

function QuotesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [convertFrom, setConvertFrom] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");

  const { data } = useQuery({
    queryKey: ["quotes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quotes")
        .select("*, clients(name,whatsapp), quote_items(description,quantity)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as QuoteRow[];
    },
  });

  function openWhatsApp(q: QuoteRow) {
    const phone = String(q.clients?.whatsapp ?? "").replace(/\D/g, "");
    if (!phone) {
      toast.error(
        "Este cliente não tem WhatsApp cadastrado. Edite o cadastro do cliente primeiro.",
      );
      return;
    }
    const items = (q.quote_items ?? [])
      .map((item) => `${item.description} (quantidade: ${item.quantity})`)
      .join(", ");
    const validity = q.validity_date
      ? ` Validade até ${new Date(`${q.validity_date}T12:00:00`).toLocaleDateString("pt-BR")}.`
      : "";
    const message = `Olá${q.clients?.name ? `, ${q.clients.name}` : ""}! Sobre o orçamento #${q.number} da Decode Analytics: ${items || q.description || "seu pedido"}. Total: ${brl(q.total)}.${validity} Para aprovar, responda esta mensagem. Como podemos ajudar?`;
    window.open(waMeLink(message, q.clients?.whatsapp), "_blank", "noopener,noreferrer");
  }

  const filtered = (data ?? []).filter((q) => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    const matchesSearch =
      !query ||
      String(q.number ?? "").includes(query) ||
      String(q.clients?.name ?? "")
        .toLocaleLowerCase("pt-BR")
        .includes(query) ||
      (q.quote_items ?? []).some((item) =>
        String(item.description ?? "")
          .toLocaleLowerCase("pt-BR")
          .includes(query),
      );
    return matchesSearch && (statusFilter === "todos" || q.status === statusFilter);
  });

  async function remove(id: string, n: number) {
    if (!(await confirmAction(`Excluir orçamento #${n}?`))) return;
    const { data: deleted, error } = await supabase
      .from("quotes")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) return toast.error(error.message);
    if (!deleted?.length)
      return toast.error("Nada foi excluído: orçamento não encontrado ou sem permissão.");
    qc.invalidateQueries({ queryKey: ["quotes"] });
  }
  async function printQuote(id: string) {
    try {
      const [quoteResult, clientResult, itemsResult, companyResult] = await Promise.all([
        supabase.from("quotes").select("*").eq("id", id).single(),
        supabase.from("quotes").select("client_id, clients(*)").eq("id", id).single(),
        supabase.from("quote_items").select("*").eq("quote_id", id),
        supabase
          .from("company_settings")
          .select("*")
          .order("updated_at", { ascending: false })
          .limit(1)
          .single(),
      ]);
      const queryError =
        quoteResult.error ?? clientResult.error ?? itemsResult.error ?? companyResult.error;
      if (queryError) {
        toast.error(`Não foi possível carregar os dados do PDF: ${queryError.message}`);
        return;
      }
      const quote = quoteResult.data;
      const client = clientResult.data?.clients;
      const company = companyResult.data;
      if (!quote || !client || !company) {
        toast.error("Faltam dados do orçamento, cliente ou empresa para gerar o PDF.");
        return;
      }
      generateQuotePDF({
        company,
        quote,
        client,
        items: itemsResult.data ?? [],
      });
    } catch (error) {
      console.error("Falha ao gerar PDF do orçamento", error);
      toast.error("Ocorreu um erro inesperado ao gerar o PDF.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Buscar orçamento"
            placeholder="Buscar cliente, produto ou nº"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Filtrar status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            <SelectItem value="em_analise">Em análise</SelectItem>
            <SelectItem value="enviado">Enviado</SelectItem>
            <SelectItem value="aprovado">Aprovado</SelectItem>
            <SelectItem value="recusado">Recusado</SelectItem>
          </SelectContent>
        </Select>
        <Button
          onClick={() => {
            setEditId(null);
            setOpen(true);
          }}
        >
          <Plus className="w-4 h-4 mr-1" />
          Novo orçamento
        </Button>
      </div>
      {/* Lista em cards touch-friendly para Mobile */}
      <div className="grid gap-3 sm:hidden">
        {filtered.map((q) => (
          <Card key={q.id} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-bold text-sm">#{q.number}</span>
              <Badge variant="outline" className="text-xs">
                {QUOTE_STATUS_LABEL[q.status] || q.status}
              </Badge>
            </div>

            <div>
              <div className="font-semibold text-base">
                {q.clients?.name || "Cliente não informado"}
              </div>
              {q.validity_date && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Válido até: {fmtDate(q.validity_date)}
                </p>
              )}
            </div>

            <div className="space-y-1 py-1 border-t border-border/60">
              <p className="text-[11px] font-medium text-muted-foreground">Itens / Serviços:</p>
              {(q.quote_items ?? []).map((item, idx) => (
                <div key={`${q.id}-${idx}`} className="text-xs flex items-center justify-between">
                  <span className="line-clamp-1">{item.description}</span>
                  <span className="text-muted-foreground font-mono ml-2">× {item.quantity}</span>
                </div>
              ))}
              {!q.quote_items?.length && (
                <span className="text-xs text-muted-foreground italic">Nenhum item listado</span>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border/60">
              <div>
                <span className="text-[11px] text-muted-foreground block">Total</span>
                <span className="font-mono font-bold text-base text-foreground">
                  {brl(q.total)}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-2 text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-950/20"
                  title="Enviar pelo WhatsApp"
                  onClick={() => openWhatsApp(q)}
                >
                  <MessageCircle className="w-4 h-4 mr-1" />
                  Whats
                </Button>
                {q.status === "aprovado" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2 text-primary"
                    title="Gerar OS"
                    onClick={() => setConvertFrom(q.id)}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1" />
                    Gerar OS
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  title="Imprimir orçamento"
                  onClick={() => printQuote(q.id)}
                >
                  <FileText className="w-4 h-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  title="Editar"
                  onClick={() => {
                    setEditId(q.id);
                    setOpen(true);
                  }}
                >
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-destructive"
                  title="Excluir"
                  onClick={() => remove(q.id, q.number)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </Card>
        ))}
        {!filtered.length && (
          <Card className="p-8 text-center text-muted-foreground text-sm">
            Nenhum orçamento encontrado
          </Card>
        )}
      </div>

      {/* Tabela completa para Desktop (sm:table) */}
      <Card className="hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th className="text-left p-3">Nº</th>
                <th className="text-left p-3">Cliente</th>
                <th className="text-left p-3">Produto / quantidade</th>
                <th className="text-left p-3 hidden md:table-cell">Status</th>
                <th className="text-left p-3 hidden md:table-cell">Validade</th>
                <th className="text-right p-3">Total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((q) => (
                <tr key={q.id} className="border-t hover:bg-muted/30">
                  <td className="p-3 font-mono">#{q.number}</td>
                  <td className="p-3">{q.clients?.name}</td>
                  <td className="p-3 min-w-48">
                    {(q.quote_items ?? []).map((item, index) => (
                      <div key={`${q.id}-${index}`} className="text-xs">
                        {item.description}{" "}
                        <span className="text-muted-foreground">× {item.quantity}</span>
                      </div>
                    ))}
                    {!q.quote_items?.length && <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="p-3 hidden md:table-cell">
                    <Badge variant="outline">{QUOTE_STATUS_LABEL[q.status]}</Badge>
                  </td>
                  <td className="p-3 hidden md:table-cell">{fmtDate(q.validity_date)}</td>
                  <td className="p-3 text-right font-mono">{brl(q.total)}</td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Abrir WhatsApp do orçamento #${q.number}`}
                      title="Enviar pelo WhatsApp"
                      onClick={() => openWhatsApp(q)}
                    >
                      <MessageCircle className="w-4 h-4 text-green-600" />
                    </Button>
                    {q.status === "aprovado" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Gerar OS a partir do orçamento #${q.number}`}
                        title="Gerar OS"
                        onClick={() => {
                          setConvertFrom(q.id);
                        }}
                      >
                        <CheckCircle2 className="w-4 h-4 text-primary" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Imprimir orçamento #${q.number}`}
                      onClick={() => printQuote(q.id)}
                    >
                      <FileText className="w-4 h-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Editar orçamento #${q.number}`}
                      onClick={() => {
                        setEditId(q.id);
                        setOpen(true);
                      }}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Excluir orçamento #${q.number}`}
                      onClick={() => remove(q.id, q.number)}
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </td>
                </tr>
              ))}
              {!data?.length && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    Nenhum orçamento encontrado
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <QuoteEditor
        open={open}
        onOpenChange={setOpen}
        id={editId}
        onSaved={() => qc.invalidateQueries({ queryKey: ["quotes"] })}
      />
      <OrderEditor
        open={!!convertFrom}
        onOpenChange={(v) => {
          if (!v) setConvertFrom(null);
        }}
        fromQuoteId={convertFrom}
        onSaved={() => {
          setConvertFrom(null);
          qc.invalidateQueries({ queryKey: ["quotes"] });
          qc.invalidateQueries({ queryKey: ["orders"] });
        }}
      />
    </div>
  );
}

function QuoteEditor({
  open,
  onOpenChange,
  id,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  id: string | null;
  onSaved: () => void;
}) {
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [services, setServices] = useState<{ id: string; name: string; base_price: number }[]>([]);
  const [form, setForm] = useState<QuoteForm>({
    client_id: "",
    description: "",
    discount: 0,
    validity_date: "",
    notes: "",
    status: "em_analise",
  });
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    if (!open) return;
    supabase
      .from("clients")
      .select("id,name")
      .order("name")
      .then(({ data }) => setClients(data ?? []));
    supabase
      .from("services")
      .select("id,name,base_price")
      .eq("active", true)
      .order("name")
      .then(({ data }) => setServices(data ?? []));
    if (id) {
      Promise.all([
        supabase.from("quotes").select("*").eq("id", id).single(),
        supabase.from("quote_items").select("*").eq("quote_id", id),
      ]).then(([q, its]) => {
        if (q.data) setForm({ ...q.data, validity_date: q.data.validity_date ?? "" });
        setItems(
          (its.data ?? []).map((i) => ({
            id: i.id,
            description: i.description,
            quantity: +i.quantity,
            unit_price: +i.unit_price,
            subtotal: +i.subtotal,
            service_id: i.service_id,
          })),
        );
      });
    } else {
      setForm({
        client_id: "",
        description: "",
        discount: 0,
        validity_date: "",
        notes: "",
        status: "em_analise",
      });
      setItems([]);
    }
  }, [open, id]);

  function update(idx: number, patch: Partial<Item>) {
    setItems((arr) => {
      const n = arr.slice();
      n[idx] = { ...n[idx], ...patch };
      n[idx].subtotal = (Number(n[idx].quantity) || 0) * (Number(n[idx].unit_price) || 0);
      return n;
    });
  }
  const subtotal = items.reduce((s, i) => s + (+i.subtotal || 0), 0);
  const total = Math.max(0, subtotal - (Number(form.discount) || 0));

  async function save() {
    if (!form.client_id) return toast.error("Selecione cliente");
    if (!items.length) return toast.error("Adicione itens");
    if (
      items.some(
        (item) =>
          !item.description.trim() ||
          !Number.isFinite(Number(item.quantity)) ||
          Number(item.quantity) <= 0 ||
          !Number.isFinite(Number(item.unit_price)) ||
          Number(item.unit_price) < 0,
      )
    ) {
      return toast.error("Revise os itens: informe descrição, quantidade positiva e preço válido.");
    }
    const discount = Number(form.discount);
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
      return toast.error("O desconto deve ser válido e não pode superar o subtotal.");
    }
    const payload = {
      client_id: form.client_id,
      description: form.description,
      discount,
      total,
      validity_date: form.validity_date || null,
      notes: form.notes,
      status: form.status,
    };
    let qid: string | null = id;
    if (!qid) {
      const res = await supabase.from("quotes").insert(payload).select("id").single();
      if (res.error || !res.data)
        return toast.error(res.error?.message || "Não foi possível criar o orçamento.");
      qid = res.data.id;
    }

    // Read the old item IDs first. Keep them intact until replacement rows and
    // the quote update both succeed.
    let oldItemIds: string[] = [];
    if (id) {
      const { data: oldItems, error: readError } = await supabase
        .from("quote_items")
        .select("id")
        .eq("quote_id", qid);
      if (readError)
        return toast.error(
          `Não foi possível preparar a atualização dos itens: ${readError.message}`,
        );
      oldItemIds = (oldItems ?? []).map((item) => item.id);
    }

    const { data: insertedItems, error: insertError } = await supabase
      .from("quote_items")
      .insert(
        items.map((i) => ({
          quote_id: qid!,
          description: i.description.trim(),
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price),
          subtotal: Number(i.quantity) * Number(i.unit_price),
          service_id: i.service_id ?? null,
        })),
      )
      .select("id");
    if (insertError || !insertedItems)
      return toast.error(
        `Não foi possível salvar os itens: ${insertError?.message ?? "resposta inválida do banco"}`,
      );

    if (id) {
      const { error: updateError } = await supabase.from("quotes").update(payload).eq("id", qid);
      if (updateError) {
        await supabase
          .from("quote_items")
          .delete()
          .in(
            "id",
            insertedItems.map((item) => item.id),
          );
        return toast.error(`Não foi possível atualizar o orçamento: ${updateError.message}`);
      }
    }

    if (oldItemIds.length) {
      const { error: deleteError } = await supabase
        .from("quote_items")
        .delete()
        .in("id", oldItemIds);
      if (deleteError) {
        return toast.error(
          "Orçamento atualizado, mas os itens anteriores não foram removidos. Revise os itens duplicados antes de continuar.",
        );
      }
    }
    toast.success("Orçamento salvo.");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{id ? "Editar" : "Novo"} orçamento</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <Label>Cliente *</Label>
              <Select
                value={form.client_id}
                onValueChange={(v) => setForm({ ...form, client_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Validade</Label>
              <Input
                type="date"
                value={form.validity_date ?? ""}
                onChange={(e) => setForm({ ...form, validity_date: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label>Descrição</Label>
            <Textarea
              value={form.description ?? ""}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <Label>Itens</Label>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setItems([...items, { description: "", quantity: 1, unit_price: 0, subtotal: 0 }])
                }
              >
                <Plus className="w-3 h-3 mr-1" />
                Adicionar
              </Button>
            </div>
            {items.map((it, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-end bg-muted/30 p-2 rounded mb-2"
              >
                <div className="col-span-12 md:col-span-5">
                  <Select
                    value={it.service_id ?? ""}
                    onValueChange={(v) => {
                      const s = services.find((x) => x.id === v);
                      update(idx, {
                        service_id: v,
                        description: s?.name ?? it.description,
                        unit_price: s?.base_price ?? it.unit_price,
                      });
                    }}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="Serviço" />
                    </SelectTrigger>
                    <SelectContent>
                      {services.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    className="mt-1"
                    placeholder="Descrição"
                    value={it.description}
                    onChange={(e) => update(idx, { description: e.target.value })}
                  />
                </div>
                <div className="col-span-3 md:col-span-2">
                  <Input
                    type="number"
                    step="0.01"
                    value={it.quantity}
                    onChange={(e) => update(idx, { quantity: Number(e.target.value) })}
                  />
                </div>
                <div className="col-span-4 md:col-span-2">
                  <Input
                    type="number"
                    step="0.01"
                    value={it.unit_price}
                    onChange={(e) => update(idx, { unit_price: Number(e.target.value) })}
                  />
                </div>
                <div className="col-span-4 md:col-span-2 text-right font-mono text-sm">
                  {brl(it.subtotal)}
                </div>
                <div className="col-span-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setItems(items.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <div>
              <Label>Desconto</Label>
              <Input
                type="number"
                step="0.01"
                value={form.discount}
                onChange={(e) => setForm({ ...form, discount: Number(e.target.value) })}
              />
            </div>
            <div>
              <Label>Status</Label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm({ ...form, status: v as QuoteForm["status"] })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(QUOTE_STATUS_LABEL).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Total</div>
              <div className="text-2xl font-bold text-primary">{brl(total)}</div>
            </div>
          </div>
          <div>
            <Label>Observações</Label>
            <Textarea
              value={form.notes ?? ""}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={save}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
