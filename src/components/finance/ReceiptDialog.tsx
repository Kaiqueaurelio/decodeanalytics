import { Copy, MessageCircle, Share2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { whatsappLink } from "@/lib/finance";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ReceiptDialogProps {
  open: boolean;
  title: string;
  text: string;
  /** WhatsApp do cliente (só dígitos ou formatado); sem ele, abre o compartilhamento genérico. */
  whatsapp?: string | null;
  /** Venda ainda não paga: oferece cobrar sem sair do PDV. */
  onCharge?: () => void;
  onClose: () => void;
}

/** Recibo/orçamento em texto pronto para copiar ou enviar no WhatsApp. */
export function ReceiptDialog({
  open,
  title,
  text,
  whatsapp,
  onCharge,
  onClose,
}: ReceiptDialogProps) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Texto copiado.");
    } catch {
      toast.error("Não consegui copiar automaticamente. Selecione o texto e copie manualmente.");
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        // Cancelar o share é decisão do usuário: não abrir WhatsApp por cima.
        if (err instanceof DOMException && err.name === "AbortError") return;
        // Outro erro do navegador: cai para o WhatsApp abaixo.
      }
    }
    window.open(whatsappLink(text, whatsapp), "_blank", "noopener,noreferrer");
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md rounded-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <pre className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800">
          {text}
        </pre>
        {onCharge && (
          <Button type="button" className="h-11 w-full rounded-xl font-black" onClick={onCharge}>
            <Wallet className="mr-1.5 h-4 w-4" /> Cobrar agora (Pix/cartão)
          </Button>
        )}
        <DialogFooter className="grid grid-cols-3 gap-2 sm:grid-cols-3">
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl font-bold"
            onClick={copy}
          >
            <Copy className="mr-1.5 h-4 w-4" /> Copiar
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl font-bold"
            onClick={() =>
              window.open(whatsappLink(text, whatsapp), "_blank", "noopener,noreferrer")
            }
          >
            <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
          </Button>
          <Button
            type="button"
            className="h-11 rounded-xl bg-[#080c16] font-black text-white hover:bg-[#1a202c]"
            onClick={share}
          >
            <Share2 className="mr-1.5 h-4 w-4" /> Compartilhar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
