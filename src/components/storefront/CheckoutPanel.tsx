import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Copy, Loader2, MessageCircle } from "lucide-react";
import { brl } from "./tokens";
import { useWaLink } from "@/hooks/useCompanyInfo";
import { estimateCouponDiscount } from "@/lib/coupon";
import { PixChargeInfo } from "@/components/billing/PixChargeInfo";

export type CheckoutItem = { id: string; name: string; quantity: number; price: number };

type Result = {
  orderNumber: number;
  receivableId: string;
  subtotal: number;
  discount: number;
  total: number;
  method: string;
  provider?: string;
  checkoutId?: string;
  paymentUrl?: string;
  pixCopyPaste?: string;
  pixValidUntil?: string | null;
  pixReference?: string | null;
  manualSettle?: boolean;
  error?: string;
};

const METHODS = [
  { id: "sumup_pix", label: "Pix (SumUp)", hint: "QR Code, confirma na hora" },
  { id: "pix_direto", label: "Pix direto", hint: "Sem taxa, conferência manual" },
  { id: "sumup_card", label: "Cartão (SumUp)", hint: "Link de pagamento" },
  { id: "stripe", label: "Stripe", hint: "Pix ou cartão no link" },
] as const;

export function CheckoutPanel({
  items,
  whatsappMessage,
  coupon: couponProp,
  onCouponChange,
}: {
  items: CheckoutItem[];
  whatsappMessage: string;
  coupon?: string;
  onCouponChange?: (coupon: string) => void;
}) {
  const waLink = useWaLink();
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [couponInternal, setCouponInternal] = useState("");
  const coupon = couponProp ?? couponInternal;
  const setCoupon = onCouponChange ?? setCouponInternal;
  const [artNote, setArtNote] = useState("");
  const [method, setMethod] = useState<string>("sumup_pix");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [qr, setQr] = useState("");
  const [paid, setPaid] = useState(false);
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const estimatedDiscount = estimateCouponDiscount(coupon, subtotal);

  useEffect(() => {
    if (result?.pixCopyPaste)
      QRCode.toDataURL(result.pixCopyPaste, { width: 260, margin: 2 })
        .then(setQr)
        .catch(() => setQr(""));
  }, [result?.pixCopyPaste]);

  useEffect(() => {
    if (!result?.provider || !result.checkoutId || paid) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/public/checkout", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "status",
            provider: result.provider,
            checkoutId: result.checkoutId,
            receivableId: result.receivableId,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.paid && data.settled) setPaid(true);
      } catch {
        /* tenta no próximo ciclo */
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [result, paid]);

  async function submit() {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/public/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          whatsapp,
          coupon: coupon.trim() || undefined,
          artNote: artNote.trim() || undefined,
          method,
          items: items.map((i) => ({ service_id: i.id, quantity: i.quantity })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Result;
      if (!res.ok || data.error) {
        setError(
          data.error || "Não foi possível finalizar agora. Tente de novo ou fale no WhatsApp.",
        );
        if (data.orderNumber) setResult(data);
        return;
      }
      setResult(data);
    } catch {
      setError("Falha de conexão. Tente de novo ou finalize pelo WhatsApp.");
    } finally {
      setLoading(false);
    }
  }

  const inputCls =
    "box-border min-h-11 w-full min-w-0 max-w-full rounded-xl border border-[var(--store-border)] bg-white px-3 text-sm text-[var(--store-text)] outline-none focus:border-[var(--store-primary-light)]";
  return (
    <div className="min-w-0 max-w-full rounded-[var(--store-radius-xl)] border border-[var(--store-border)] bg-white p-5 shadow-[var(--store-shadow-sm)] sm:p-6">
      <h2 className="text-lg font-extrabold text-[var(--store-primary)]">Finalizar na loja</h2>
      <p className="mt-1 text-xs text-[var(--store-text-muted)]">
        Pague aqui mesmo com Pix ou cartão. Entrega e arte combinamos depois do pedido.
      </p>
      {!result ? (
        <div className="mt-4 space-y-3" data-ella-avoid>
          <input
            aria-label="Seu nome"
            placeholder="Seu nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
          />
          <input
            aria-label="Seu WhatsApp com DDD"
            placeholder="WhatsApp com DDD"
            inputMode="tel"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            className={inputCls}
          />
          <input
            aria-label="Cupom de desconto"
            placeholder="Cupom (ex.: BEMVINDO10)"
            value={coupon}
            onChange={(e) => setCoupon(e.target.value)}
            className={inputCls}
          />
          <textarea
            aria-label="Arte e detalhes do pedido"
            placeholder="Arte/detalhes: link da arte, tamanho, cores… (ou envie a arte no WhatsApp depois)"
            value={artNote}
            onChange={(e) => setArtNote(e.target.value)}
            rows={2}
            className={`${inputCls} py-2`}
          />
          <div
            className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2"
            role="radiogroup"
            aria-label="Forma de pagamento"
          >
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={method === m.id}
                onClick={() => setMethod(m.id)}
                className={`min-h-11 rounded-xl border p-2 text-left ${method === m.id ? "border-[var(--store-primary)] bg-[var(--store-surface-soft)]" : "border-[var(--store-border)] bg-white"}`}
              >
                <span className="block text-sm font-bold text-[var(--store-text)]">{m.label}</span>
                <span className="block text-[11px] text-[var(--store-text-muted)]">{m.hint}</span>
              </button>
            ))}
          </div>
          <div className="space-y-1 border-t border-[var(--store-border)] pt-3 text-sm">
            <div className="flex justify-between text-[var(--store-text-muted)]">
              <span>Subtotal</span>
              <span>{brl(subtotal)}</span>
            </div>
            {estimatedDiscount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Cupom BEMVINDO10 (10%, 1ª compra)</span>
                <span>-{brl(estimatedDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between font-extrabold text-[var(--store-text)]">
              <span>Total</span>
              <span>{brl(subtotal - estimatedDiscount)}</span>
            </div>
            <p className="text-[11px] text-[var(--store-text-muted)]">
              Preço e cupom são conferidos no servidor ao finalizar. Entrega a combinar.
            </p>
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={loading || !items.length}
            onClick={submit}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[var(--store-radius-md)] bg-[var(--store-primary)] text-sm font-extrabold uppercase tracking-wide text-white disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : null} Pagar agora
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-3 text-center">
          <p className="font-extrabold text-[var(--store-primary)]">
            Pedido #{result.orderNumber} criado · {brl(result.total)}
          </p>
          {result.discount > 0 && (
            <p className="text-sm text-emerald-600">Cupom aplicado: -{brl(result.discount)}</p>
          )}
          {paid ? (
            <p className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">
              <CheckCircle2 className="h-5 w-5" /> Pagamento confirmado! A equipe já vê seu pedido
              no painel.
            </p>
          ) : result.pixCopyPaste ? (
            <>
              {qr && <img src={qr} alt="QR Code Pix" className="mx-auto h-52 w-52" />}
              <p className="break-all rounded-xl bg-[var(--store-surface-soft)] p-3 text-left text-[11px]">
                {result.pixCopyPaste}
              </p>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(result.pixCopyPaste!)}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--store-border)] px-4 text-sm font-bold"
              >
                <Copy className="h-4 w-4" /> Copiar código Pix
              </button>
              <PixChargeInfo
                code={result.pixCopyPaste}
                expectedAmount={result.total}
                validUntil={result.pixValidUntil}
                manualSettle={result.manualSettle}
                reference={result.pixReference ?? result.checkoutId}
              />
              <p className="text-xs text-[var(--store-text-muted)]">
                {result.manualSettle
                  ? "Pix direto: após pagar, avise no WhatsApp para conferirmos e darmos baixa."
                  : "Aguardando pagamento… esta tela confirma sozinha quando o provedor confirmar."}
              </p>
            </>
          ) : result.paymentUrl ? (
            <>
              <a
                href={result.paymentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 w-full items-center justify-center rounded-[var(--store-radius-md)] bg-[var(--store-primary)] text-sm font-extrabold uppercase text-white"
              >
                Abrir pagamento
              </a>
              <p className="text-xs text-[var(--store-text-muted)]">
                Aguardando pagamento… esta tela confirma sozinha.
              </p>
            </>
          ) : null}
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
      <a
        href={waLink(whatsappMessage)}
        target="_blank"
        rel="noopener noreferrer"
        data-ella-avoid
        className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--store-radius-md)] border border-[var(--store-border)] text-sm font-bold text-[var(--store-primary)]"
      >
        <MessageCircle className="h-4 w-4" /> Prefiro finalizar pelo WhatsApp
      </a>
    </div>
  );
}
