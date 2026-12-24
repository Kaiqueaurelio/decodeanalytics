import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { christmasDayKey, shouldShowChristmasPopup } from "@/lib/christmas";

const STORAGE_KEY = "decode-natal-popup-dia";

/** Pop-up Feliz Natal aprovado: X para fechar, no máximo 1x por dia neste aparelho. */
export function ChristmasPopup() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let last: string | null = null;
    try {
      last = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      last = null;
    }
    if (!shouldShowChristmasPopup(last, christmasDayKey())) return;
    const timer = window.setTimeout(() => setOpen(true), 800);
    return () => window.clearTimeout(timer);
  }, []);

  const close = useCallback(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, christmasDayKey());
    } catch {
      /* aparelho sem storage: só fecha */
    }
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Feliz Natal — Decode Analytics"
      onClick={close}
    >
      <div
        className="relative w-full max-w-[min(92vw,430px)] overflow-hidden rounded-[28px] border-2 border-[#d4af37] shadow-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src="/brand/natal-card.svg"
          alt="Feliz Natal! Que Deus abençoe o seu lar, renove a sua fé e encha o seu coração de paz, saúde e gratidão. Boas Festas! Decode Analytics"
          className="block max-h-[86dvh] w-full object-cover"
          width={720}
          height={900}
        />
        <button
          type="button"
          onClick={close}
          aria-label="Fechar cartão de Natal"
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full border border-[#f0cd82] bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0cd82]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
