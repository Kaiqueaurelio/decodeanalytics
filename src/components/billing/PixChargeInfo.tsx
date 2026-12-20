// Conferência do Pix exibida junto do QR: valor exato lido do
// copia-e-cola, referência/txid, validade e aviso de que a baixa só
// acontece com confirmação (provedor) ou conferência manual (Pix
// direto) — nunca só pela imagem do QR.
import { parsePixCopyPaste } from "@/lib/pix-brcode";
import { brl } from "@/lib/format";

export function PixChargeInfo({
  code,
  expectedAmount,
  validUntil,
  manualSettle,
  reference,
}: {
  code: string;
  expectedAmount: number;
  validUntil?: string | null;
  manualSettle?: boolean;
  reference?: string | null;
}) {
  const info = parsePixCopyPaste(code);
  const amountMatches =
    info.amount != null && Math.round(info.amount * 100) === Math.round(expectedAmount * 100);
  const ref = info.txid ?? reference ?? null;
  return (
    <div className="space-y-1 rounded-xl border border-border bg-muted/40 p-3 text-left text-xs">
      <p>
        Valor no código:{" "}
        <strong>{info.amount != null ? brl(info.amount) : "não informado no código"}</strong>
        {info.amount != null &&
          (amountMatches ? " — confere com a cobrança." : " — NÃO confere, não pague.")}
      </p>
      {ref && (
        <p>
          Referência: <span className="break-all font-mono">{ref}</span>
        </p>
      )}
      {validUntil ? (
        <p>
          Válido até{" "}
          {new Date(validUntil).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.
          Depois disso, gere um novo código.
        </p>
      ) : manualSettle ? (
        <p>
          Pix direto (QR estático): sem expiração automática. Confira valor e destinatário no app
          do banco antes de pagar.
        </p>
      ) : (
        <p>
          O provedor não informou validade neste código; se o banco recusar por expirado, gere um
          novo.
        </p>
      )}
      {!info.crcValid && (
        <p className="font-bold text-red-600">
          Código Pix inválido (conferência falhou) — gere um novo, não pague este.
        </p>
      )}
      <p className="text-muted-foreground">
        {manualSettle
          ? "A baixa é manual: só depois de conferir o recebimento na conta."
          : "A baixa acontece sozinha só quando o provedor confirmar o pagamento — a tela do QR não confirma nada."}
      </p>
    </div>
  );
}
