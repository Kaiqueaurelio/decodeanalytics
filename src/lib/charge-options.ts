export type ChargeMethod = "pix" | "sumup-pix" | "sumup-card" | "stripe";

export const CHARGE_METHOD_KEY = "decode-charge-method";

export interface ChargeOption {
  method: ChargeMethod;
  title: string;
  description: string;
  detail: string;
}

// A SumUp não mistura Pix e cartão no mesmo link: checkout criado com
// payment_type "pix" mostra só Pix; sem ele, só cartão/carteiras.
// Por isso são duas escolhas separadas, sem prometer os dois num link só.
export const CHARGE_OPTIONS: ChargeOption[] = [
  {
    method: "pix",
    title: "Pix direto",
    description: "Chave Pix da Decode, sem taxa de intermediário.",
    detail: "Você confirma o recebimento e dá baixa no caixa.",
  },
  {
    method: "sumup-pix",
    title: "SumUp Pix",
    description: "Link de pagamento Pix da sua conta SumUp.",
    detail: "Baixa automática quando o pagamento confirma.",
  },
  {
    method: "sumup-card",
    title: "SumUp cartão",
    description: "Link de cartão da sua conta SumUp (sem Pix).",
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
  return pixConfigured ? "pix" : "sumup-pix";
}

export function loadLastChargeMethod(
  storage: Pick<Storage, "getItem"> | null | undefined,
): ChargeMethod | null {
  try {
    const value = storage?.getItem(CHARGE_METHOD_KEY);
    // "sumup" era o método antigo (link único); vira SumUp Pix.
    if (value === "sumup") return "sumup-pix";
    return value === "pix" || value === "sumup-pix" || value === "sumup-card" || value === "stripe"
      ? value
      : null;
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
