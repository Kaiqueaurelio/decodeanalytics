// Forma de pagamento da baixa MANUAL: quem baixa escolhe como o
// cliente pagou de verdade (dinheiro/Pix/cartão). Antes a tela
// reaproveitava a forma original da cobrança ou caía em "pix" por
// padrão — foi assim que a OS #1029, paga em dinheiro, entrou no
// caixa rotulada "pix" (20/12/2026).
export type ManualSettleMethod = "dinheiro" | "pix" | "cartao";

export const MANUAL_SETTLE_OPTIONS: ReadonlyArray<{
  value: ManualSettleMethod;
  label: string;
}> = [
  { value: "dinheiro", label: "Dinheiro" },
  { value: "pix", label: "Pix" },
  { value: "cartao", label: "Cartão" },
];

export function manualSettleLabel(method: ManualSettleMethod): string {
  return MANUAL_SETTLE_OPTIONS.find((o) => o.value === method)?.label ?? method;
}

/**
 * Pré-seleção honesta a partir do que a cobrança já diz. Só sugere;
 * quem confirma pode trocar antes de baixar. Valores antigos livres
 * ("Cobrança avulsa", "sumup", "stripe") viram a forma mais próxima.
 */
export function defaultManualSettleMethod(
  ...hints: Array<string | null | undefined>
): ManualSettleMethod {
  const text = hints
    .filter(Boolean)
    .join(" ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  if (text.includes("dinheiro") || text.includes("especie")) return "dinheiro";
  if (
    text.includes("cartao") ||
    text.includes("card") ||
    text.includes("credito") ||
    text.includes("debito")
  )
    return "cartao";
  return "pix";
}
