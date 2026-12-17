import { useEffect, useRef, useState, type ReactNode } from "react";
import { Delete, Lock, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  PIN_LOCK_EVENT,
  hasPin,
  isUnlocked,
  isValidPin,
  removePin,
  setPin,
  verifyPin,
} from "@/lib/pin-lock";

export function PinGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(() => isUnlocked());
  const [pin, setPinValue] = useState("");
  const [wait, setWait] = useState(0);
  const [error, setError] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    const onLock = () => {
      setUnlocked(isUnlocked());
      setPinValue("");
    };
    window.addEventListener(PIN_LOCK_EVENT, onLock);
    return () => window.removeEventListener(PIN_LOCK_EVENT, onLock);
  }, []);

  useEffect(() => {
    if (!wait) return;
    const t = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000);
    return () => clearInterval(t);
  }, [wait > 0]);

  async function submit(value: string) {
    if (busy.current || wait > 0 || !isValidPin(value)) return;
    busy.current = true;
    const result = await verifyPin(value);
    busy.current = false;
    if (result.ok) {
      setUnlocked(true);
      setPinValue("");
      setError("");
    } else {
      setPinValue("");
      setWait(result.wait);
      setError(
        result.wait
          ? `PIN incorreto. Aguarde ${result.wait}s para tentar de novo.`
          : "PIN incorreto. Tente de novo.",
      );
    }
  }

  function press(digit: string) {
    if (wait > 0) return;
    const next = (pin + digit).slice(0, 6);
    setPinValue(next);
    setError("");
    if (next.length === 6) void submit(next);
  }

  if (unlocked) return <>{children}</>;

  return (
    <main className="grid min-h-dvh place-items-center bg-[#080c16] p-4 text-white">
      <Card className="w-full max-w-sm border-white/10 bg-[#0b1026] p-6 text-white shadow-2xl">
        <div className="text-center">
          <img
            src="/brand/decode-logo.png"
            alt="Decode Analytics"
            className="mx-auto h-10 w-auto"
          />
          <Lock className="mx-auto mt-5 h-8 w-8 text-[#22d3ee]" aria-hidden />
          <h1 className="mt-2 text-xl font-bold">Painel travado</h1>
          <p className="mt-1 text-sm text-slate-300">Digite seu PIN de 6 dígitos deste aparelho.</p>
        </div>
        <div className="my-6 flex justify-center gap-2" aria-label={`${pin.length} de 6 dígitos`}>
          {Array.from({ length: 6 }).map((_, i) => (
            <span
              key={i}
              className={`h-3.5 w-3.5 rounded-full border ${i < pin.length ? "border-[#22d3ee] bg-[#22d3ee]" : "border-white/30"}`}
            />
          ))}
        </div>
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-center text-sm"
          >
            {wait > 0 ? `Aguarde ${wait}s para tentar de novo.` : error}
          </p>
        )}
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0"].map((d, i) =>
            d ? (
              <Button
                key={i}
                type="button"
                variant="outline"
                disabled={wait > 0}
                onClick={() => press(d)}
                className="h-14 border-white/15 bg-white/5 text-xl font-bold text-white hover:bg-white/10"
              >
                {d}
              </Button>
            ) : (
              <span key={i} />
            ),
          )}
          <Button
            type="button"
            variant="outline"
            aria-label="Apagar dígito"
            onClick={() => setPinValue((p) => p.slice(0, -1))}
            className="h-14 border-white/15 bg-white/5 text-white hover:bg-white/10"
          >
            <Delete className="h-5 w-5" />
          </Button>
        </div>
        <p className="mt-5 text-center text-xs leading-relaxed text-slate-400">
          Trava rápida deste aparelho. Não substitui seu login e senha.
          <br />
          Esqueceu o PIN? Saia da conta e entre de novo, ou remova em Configurações após
          desbloquear.
        </p>
      </Card>
    </main>
  );
}

export function PinSettings() {
  const [exists, setExists] = useState(() => hasPin());
  const [pin, setPinValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!isValidPin(pin)) return toast.error("O PIN precisa ter exatamente 6 dígitos.");
    if (pin !== confirm) return toast.error("A confirmação não bate com o PIN.");
    setBusy(true);
    try {
      await setPin(pin);
      setExists(true);
      setPinValue("");
      setConfirm("");
      toast.success("PIN salvo neste aparelho. Use o botão Travar no menu para testar.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não consegui salvar o PIN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="h-5 w-5 text-primary" /> Trava PIN do painel
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          PIN de 6 dígitos só neste aparelho, guardado como hash com salt — nunca em texto. É uma
          trava rápida contra uso casual com a sessão aberta;{" "}
          <strong>não substitui login e senha</strong>.
          {exists ? " PIN ativo neste aparelho." : " Nenhum PIN definido neste aparelho."}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="pin-new">{exists ? "Novo PIN (6 dígitos)" : "PIN (6 dígitos)"}</Label>
          <Input
            id="pin-new"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={pin}
            onChange={(e) => setPinValue(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="••••••"
          />
        </div>
        <div>
          <Label htmlFor="pin-confirm">Confirmar PIN</Label>
          <Input
            id="pin-confirm"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="••••••"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={save} disabled={busy}>
          {exists ? "Alterar PIN" : "Definir PIN"}
        </Button>
        {exists && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              removePin();
              setExists(false);
              toast.success("PIN removido deste aparelho.");
            }}
          >
            Remover PIN
          </Button>
        )}
      </div>
    </Card>
  );
}
