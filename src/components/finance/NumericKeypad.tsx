import { useEffect, useState } from "react";
import { Delete } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { brl } from "@/lib/format";

export type KeypadMode = "money" | "quantity" | "percent";

interface NumericKeypadProps {
  open: boolean;
  title: string;
  mode?: KeypadMode;
  initialValue?: number;
  onClose: () => void;
  onConfirm: (value: number) => void;
}

/**
 * Teclado numérico grande estilo caixa registradora.
 * money: dígitos entram como centavos (1234 = R$ 12,34).
 * quantity/percent: dígitos inteiros.
 */
export function NumericKeypad({
  open,
  title,
  mode = "money",
  initialValue = 0,
  onClose,
  onConfirm,
}: NumericKeypadProps) {
  const [digits, setDigits] = useState("0");

  useEffect(() => {
    if (!open) return;
    const initial =
      mode === "money"
        ? String(Math.round(Math.abs(initialValue) * 100))
        : String(Math.round(Math.abs(initialValue)));
    setDigits(initial.replace(/^0+(?=\d)/, "") || "0");
  }, [open, initialValue, mode]);

  const numeric = Number(digits) || 0;
  const value = mode === "money" ? numeric / 100 : numeric;
  const display =
    mode === "money" ? brl(value) : mode === "percent" ? `${numeric}%` : String(numeric);

  function press(key: string) {
    setDigits((current) => {
      if (key === "back") return current.length <= 1 ? "0" : current.slice(0, -1);
      if (key === "clear") return "0";
      const next = (current === "0" ? "" : current) + key;
      return next.length > 12 ? current : next;
    });
  }

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "00", "back"];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-sm rounded-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="rounded-2xl bg-[#080c16] px-4 py-5 text-center">
          <span className="text-4xl font-black tabular-nums text-white">{display}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {keys.map((key) => (
            <Button
              key={key}
              type="button"
              variant="outline"
              className={
                key === "back"
                  ? "col-span-3 h-14 rounded-2xl text-lg font-black"
                  : "h-16 rounded-2xl text-2xl font-black active:scale-95"
              }
              onClick={() => press(key)}
              aria-label={
                key === "back" ? "Apagar último dígito" : key === "clear" ? "Limpar" : key
              }
            >
              {key === "back" ? (
                <span className="flex items-center gap-2 text-base">
                  <Delete className="h-5 w-5" /> Apagar
                </span>
              ) : key === "clear" ? (
                "C"
              ) : (
                key
              )}
            </Button>
          ))}
        </div>
        <DialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            className="h-12 rounded-2xl font-bold"
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            className="h-12 rounded-2xl bg-[#080c16] font-black text-white hover:bg-[#1a202c]"
            onClick={() => {
              onConfirm(value);
              onClose();
            }}
          >
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
