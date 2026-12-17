export type ChargeMethod = "pix" | "sumup" | "stripe";

export const CHARGE_METHOD_KEY = "decode-charge-method";

export interface ChargeOption {
  method: ChargeMethod;
  title: string;
  description: string;
  detail: string;
}

export const CHARGE_OPTIONS: ChargeOption[] = [
  {
    method: "pix",
    title: "Pix direto",
    description: "Chave Pix da Decode, sem taxa de intermediário.",
    detail: "Você confirma o recebimento e dá baixa no caixa.",
  },
  {
    method: "sumup",
    title: "SumUp",
    description: "Link de pagamento Pix/cartão da sua conta SumUp.",
    detail: "Baixa automática quando o pagamento confirma.",
  },
  {
    method: "stripe",
    title: "Stripe",
    description: "Link Pix/cartão da sua conta Stripe.",
    detail: "Pix 1,19% · cartão 3,99% + R$ 0,39 (cartão em 30 dias).",
  },
];

export function recommendedMethod(pixConfigured: boolean): ChargeMethod {
  return pixConfigured ? "pix" : "sumup";
}

export function loadLastChargeMethod(
  storage: Pick<Storage, "getItem"> | null | undefined,
): ChargeMethod | null {
  try {
    const value = storage?.getItem(CHARGE_METHOD_KEY);
    return value === "pix" || value === "sumup" || value === "stripe" ? value : null;
  } catch {
    return null;
  }
}

export function saveLastChargeMethod(
  storage: Pick<Storage, "setItem"> | null | undefined,
  method: ChargeMethod,
) {
  try {
    storage?.setItem(CHARGE_METHOD_KEY, method);
  } catch {
    // preferência local é opcional
  }
}
