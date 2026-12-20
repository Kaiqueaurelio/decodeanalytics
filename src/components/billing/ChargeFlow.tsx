// Fluxo Cobrar compartilhado: Contas a Receber, PDV e Pagamentos usam o
// mesmo diálogo (Pix direto, SumUp Pix QR no app, SumUp cartão, Stripe),
// sempre a partir de uma conta a receber rastreável. Baixa só com
// pagamento confirmado pelo provedor (webhook/polling).
import { waMeLink } from "@/lib/whatsapp";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { brl } from "@/lib/format";
import {
  describeEdgeError,
  fetchBillingCharge,
  SUMUP_MIN_AMOUNT,
  SUMUP_NOT_CONFIGURED,
  SUMUP_SETUP_STEPS,
} from "@/lib/sumup";
import { STRIPE_NOT_CONFIGURED, STRIPE_SETUP_STEPS } from "@/lib/stripe";
import { buildPixCopyPaste } from "@/lib/pix-brcode";
import { PixChargeInfo } from "@/components/billing/PixChargeInfo";
import {
  CHARGE_OPTIONS,
  loadLastChargeMethod,
  recommendedMethod,
  saveLastChargeMethod,
  type ChargeMethod,
} from "@/lib/charge-options";

export type ChargeTarget = {
  receivableId: string;
  amount: number;
  clientName: string | null;
  orderNumber: number | null;
  whatsapp: string | null;
};

type GeneratedCharge = {
  methodLabel: string;
  amount: number;
  clientName: string | null;
  orderNumber: number | null;
  url?: string;
  pixCopyPaste?: string;
  pixValidUntil?: string | null;
  reference?: string | null;
  // Pix direto: sem provedor confirmando, a baixa é manual.
  manualSettle?: boolean;
  whatsapp: string | null;
};

export function ChargeFlowDialogs({
  target,
  onClose,
}: {
  target: ChargeTarget | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<ChargeMethod | null>(null);
  const [generated, setGenerated] = useState<GeneratedCharge | null>(null);
  const [setup, setSetup] = useState<"sumup" | "stripe" | null>(null);
  const [lastMethod, setLastMethod] = useState<ChargeMethod | null>(() =>
    typeof window === "undefined" ? null : loadLastChargeMethod(window.localStorage),
  );

  const { data: company } = useQuery({
    queryKey: ["company-settings-pix-billing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_settings")
        .select("name,pix_key,whatsapp")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as { name: string | null; pix_key: string | null } | null;
    },
  });
  const pixKey = company?.pix_key?.trim() || null;

  const [pixQrDataUrl, setPixQrDataUrl] = useState<string | null>(null);
  useEffect(() => {
    const code = generated?.pixCopyPaste;
    if (!code) {
      setPixQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(code, { width: 280, margin: 2 })
      .then((url) => {
        if (!cancelled) setPixQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPixQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [generated?.pixCopyPaste]);

  async function showGenerated(charge: GeneratedCharge) {
    setGenerated(charge);
    qc.invalidateQueries({ queryKey: ["receivables"] });
    qc.invalidateQueries({ queryKey: ["pagamentos"] });
    try {
      await navigator.clipboard.writeText(charge.pixCopyPaste ?? charge.url ?? "");
      toast.success(
        charge.pixCopyPaste
          ? "Pix criado e copia-e-cola copiado. Mostre o QR ou envie ao cliente."
          : "Link criado e copiado. Confira e envie ao cliente.",
      );
    } catch {
      toast.success(
        charge.pixCopyPaste
          ? "Pix criado. Copie pelo botão do diálogo."
          : "Link criado. Copie pelo botão do diálogo.",
      );
    }
  }

  async function choose(method: ChargeMethod) {
    if (!target || busy) return;
    saveLastChargeMethod(window.localStorage, method);
    setLastMethod(method);
    if (method === "pix") {
      if (!pixKey) {
        toast.error("Chave Pix não configurada em Configurações.");
        return;
      }
      // Pix direto também mostra QR + copia-e-cola (BR Code gerado da
      // chave), igual ao SumUp Pix; copiar é só bônus.
      try {
        const txid = target.orderNumber
          ? `DECODE${target.orderNumber}`
          : `DECODE${target.receivableId.replace(/-/g, "").slice(0, 12)}`;
        const pixCopyPaste = buildPixCopyPaste({
          pixKey,
          amount: target.amount,
          merchantName: company?.name?.trim() || "Decode Analytics",
          merchantCity: "Carapicuiba",
          txid,
        });
        await showGenerated({
          methodLabel: "Pix direto",
          amount: target.amount,
          clientName: target.clientName,
          orderNumber: target.orderNumber,
          pixCopyPaste,
          reference: txid,
          manualSettle: true,
          whatsapp: target.whatsapp,
        });
      } catch {
        toast.error("Não foi possível gerar o QR Pix. Confira a chave em Configurações.");
      }
      return;
    }
    if (method !== "stripe" && target.amount < SUMUP_MIN_AMOUNT) {
      toast.error(
        `A SumUp só aceita cobrança a partir de ${brl(SUMUP_MIN_AMOUNT)}. Esta conta é de ${brl(target.amount)}.`,
      );
      return;
    }
    setBusy(method);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("Sessão expirada. Entre de novo para cobrar.");
        return;
      }
      const isStripe = method === "stripe";
      const { ok, payload } = await fetchBillingCharge(
        isStripe ? "/api/billing/stripe-checkout" : "/api/billing/sumup-checkout",
        isStripe
          ? { receivableId: target.receivableId }
          : {
              receivableId: target.receivableId,
              method: method === "sumup-pix" ? "pix" : "card",
              redirectUrl: `${window.location.origin}/receivables`,
            },
        session.access_token,
      );
      if (payload.code === SUMUP_NOT_CONFIGURED) return setSetup("sumup");
      if (payload.code === STRIPE_NOT_CONFIGURED) return setSetup("stripe");
      if (method === "sumup-pix") {
        if (!ok || payload.error || !payload.pixCopyPaste) {
          toast.error(describeEdgeError(payload, "Não foi possível gerar o Pix SumUp."));
          return;
        }
        await showGenerated({
          methodLabel: "SumUp Pix",
          amount: target.amount,
          clientName: target.clientName,
          orderNumber: target.orderNumber,
          pixCopyPaste: payload.pixCopyPaste,
          pixValidUntil: payload.pixValidUntil ?? null,
          reference: payload.checkoutId ?? null,
          whatsapp: target.whatsapp,
        });
        return;
      }
      if (!ok || payload.error || !payload.paymentUrl) {
        toast.error(
          describeEdgeError(
            payload,
            isStripe
              ? "Não foi possível criar a cobrança Stripe."
              : "Não foi possível criar a cobrança SumUp.",
          ),
        );
        return;
      }
      await showGenerated({
        methodLabel: isStripe ? "Stripe — Pix e cartão" : "SumUp cartão",
        amount: target.amount,
        clientName: target.clientName,
        orderNumber: target.orderNumber,
        url: payload.paymentUrl,
        whatsapp: target.whatsapp,
      });
    } finally {
      setBusy(null);
    }
  }

  const recommended = recommendedMethod(Boolean(pixKey));

  return (
    <>
      <Dialog
        open={Boolean(target) && !generated && !setup}
        onOpenChange={(open) => !open && onClose()}
      >
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>Como quer cobrar?</DialogTitle>
            <DialogDescription>
              {target
                ? `${brl(target.amount)}${target.clientName ? ` · ${target.clientName}` : ""}${target.orderNumber ? ` · OS #${target.orderNumber}` : ""}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {CHARGE_OPTIONS.map((option) => (
              <button
                key={option.method}
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void choose(option.method)}
                className="w-full rounded-xl border p-3 text-left transition hover:border-primary/60 min-h-11 disabled:opacity-60"
              >
                <span className="flex items-center gap-2 font-bold">
                  {option.title}
                  {recommended === option.method && <Badge>Recomendado</Badge>}
                  {lastMethod === option.method && <Badge variant="outline">Última usada</Badge>}
                  {busy === option.method && <Loader2 className="h-4 w-4 animate-spin" />}
                </span>
                <span className="mt-1 block text-sm">{option.description}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{option.detail}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(generated)}
        onOpenChange={(open) => {
          if (!open) {
            setGenerated(null);
            onClose();
          }
        }}
      >
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {generated?.pixCopyPaste
                ? "Pix criado — mostre o QR Code"
                : "Link de cobrança criado"}
            </DialogTitle>
            <DialogDescription>
              {generated
                ? `${generated.methodLabel} · ${brl(generated.amount)}` +
                  (generated.clientName ? ` · ${generated.clientName}` : "") +
                  (generated.orderNumber ? ` · OS #${generated.orderNumber}` : "")
                : ""}
            </DialogDescription>
          </DialogHeader>
          {generated && (
            <div className="space-y-3">
              {generated.pixCopyPaste ? (
                <>
                  {pixQrDataUrl ? (
                    <img
                      src={pixQrDataUrl}
                      alt="QR Code Pix para pagamento"
                      className="mx-auto h-56 w-56 rounded-xl bg-white p-2"
                    />
                  ) : (
                    <p className="text-center text-sm text-muted-foreground">
                      Gerando o QR Code… o copia-e-cola abaixo já funciona.
                    </p>
                  )}
                  <textarea
                    readOnly
                    value={generated.pixCopyPaste}
                    aria-label="Pix copia e cola"
                    rows={3}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full rounded-md border bg-transparent p-3 text-xs break-all"
                  />
                  <PixChargeInfo
                    code={generated.pixCopyPaste}
                    expectedAmount={generated.amount}
                    validUntil={generated.pixValidUntil}
                    manualSettle={generated.manualSettle}
                    reference={generated.reference}
                  />
                </>
              ) : (
                <Input
                  readOnly
                  value={generated.url ?? ""}
                  aria-label="Link de pagamento"
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-h-11 text-sm"
                />
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                {generated.url && (
                  <Button asChild className="min-h-11">
                    <a href={generated.url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="mr-2 h-4 w-4" /> Abrir link
                    </a>
                  </Button>
                )}
                <Button
                  type="button"
                  variant={generated.pixCopyPaste ? "default" : "outline"}
                  className="min-h-11"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        generated.pixCopyPaste ?? generated.url ?? "",
                      );
                      toast.success(
                        generated.pixCopyPaste ? "Pix copia-e-cola copiado." : "Link copiado.",
                      );
                    } catch {
                      toast.error(
                        "Não consegui copiar. Selecione o texto acima e copie manualmente.",
                      );
                    }
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" />{" "}
                  {generated.pixCopyPaste ? "Copiar Pix copia-e-cola" : "Copiar link"}
                </Button>
                {generated.whatsapp && (
                  <Button asChild variant="outline" className="min-h-11 sm:col-span-2">
                    <a
                      href={waMeLink(
                        generated.pixCopyPaste
                          ? `Olá${generated.clientName ? `, ${generated.clientName}` : ""}! Segue o Pix da Decode Analytics no valor de ${brl(generated.amount)}. Copia-e-cola: ${generated.pixCopyPaste}`
                          : `Olá${generated.clientName ? `, ${generated.clientName}` : ""}! Segue o link de pagamento da Decode Analytics (${generated.methodLabel}) no valor de ${brl(generated.amount)}: ${generated.url}`,
                        generated.whatsapp,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle className="mr-2 h-4 w-4" /> Enviar no WhatsApp
                    </a>
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {generated.manualSettle
                  ? "Pix direto, sem taxa: confirme o recebimento na sua conta e dê baixa manual nesta cobrança."
                  : generated.pixCopyPaste
                    ? "Aguardando o pagamento: a baixa no caixa acontece sozinha quando o Pix confirmar."
                    : "A baixa no caixa acontece sozinha quando o pagamento for confirmado."}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => {
                setGenerated(null);
                onClose();
              }}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(setup)} onOpenChange={(open) => !open && setSetup(null)}>
        <DialogContent className="w-[calc(100%-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {setup === "stripe" ? "Ligar a Stripe (uma vez só)" : "Ligar a SumUp (uma vez só)"}
            </DialogTitle>
            <DialogDescription>
              A chave fica só no servidor, nunca no site nem no chat. Sem ela, o resto continua
              funcionando normalmente.
            </DialogDescription>
          </DialogHeader>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {(setup === "stripe" ? STRIPE_SETUP_STEPS : SUMUP_SETUP_STEPS).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <DialogFooter>
            <Button onClick={() => setSetup(null)}>Entendi</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
