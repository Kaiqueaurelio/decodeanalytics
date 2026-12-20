// Escolha da forma de pagamento na baixa manual (Contas a Receber e
// Pagamentos): dinheiro/Pix/cartão, para o caixa registrar como o
// cliente pagou de verdade — nunca o rótulo original da cobrança.
import {
  MANUAL_SETTLE_OPTIONS,
  type ManualSettleMethod,
} from "@/lib/manual-settle";

export function SettleMethodPicker({
  value,
  onChange,
  disabled,
}: {
  value: ManualSettleMethod;
  onChange: (method: ManualSettleMethod) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Como o cliente pagou?</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Forma de pagamento">
        {MANUAL_SETTLE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`min-h-11 rounded-xl border px-2 text-sm font-bold transition disabled:opacity-60 ${
              value === option.value
                ? "border-primary bg-primary/10 text-primary"
                : "border-border hover:border-primary/60"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
