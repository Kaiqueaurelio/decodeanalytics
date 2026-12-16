import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { MASCOT_MOOD_SRC, type MascotMessage } from "./tips";

export type BubblePlacement = {
  vertical: "above" | "below";
  horizontal: "left" | "right";
};

interface EllaSpeechBubbleProps {
  message: MascotMessage;
  /** Saída suave: o pai mantém montado por ~190ms com esta classe. */
  exiting?: boolean;
  destination: string;
  placement: BubblePlacement;
  tipsMuted: boolean;
  showProductsAction?: boolean;
  onShowProducts?: () => void;
  onDismiss: () => void;
  onMuteTips: () => void;
  onUnmuteTips: () => void;
}

export function EllaSpeechBubble({
  message,
  exiting = false,
  destination,
  placement,
  tipsMuted,
  showProductsAction,
  onShowProducts,
  onDismiss,
  onMuteTips,
  onUnmuteTips,
}: EllaSpeechBubbleProps) {
  const stopPointer = (event: React.PointerEvent) => {
    event.stopPropagation();
  };

  const verticalClass =
    placement.vertical === "above" ? "bottom-[calc(100%+10px)]" : "top-[calc(100%+10px)]";
  const horizontalClass = placement.horizontal === "left" ? "right-0" : "left-0";

  const tailVerticalClass =
    placement.vertical === "above" ? "-bottom-1.5 border-b border-r" : "-top-1.5 border-t border-l";
  const tailHorizontalClass = placement.horizontal === "left" ? "right-7" : "left-7";

  const isCompact = !message.showActions;

  return (
    <div
      role="status"
      aria-live="polite"
      onPointerDown={stopPointer}
      style={{
        transformOrigin: `${placement.horizontal === "left" ? "calc(100% - 28px)" : "28px"} ${
          placement.vertical === "above" ? "100%" : "0%"
        }`,
      }}
      className={`${exiting ? "ella-bubble-exit" : "ella-bubble-pop"} absolute ${verticalClass} ${horizontalClass} z-20 ${
        isCompact ? "w-max max-w-[min(250px,calc(100vw-24px))]" : "w-[min(278px,calc(100vw-24px))]"
      } rounded-2xl border border-[#8B5CF6]/50 bg-[#1B1140]/95 ${
        isCompact ? "px-3 py-2" : "p-3"
      } text-slate-100 shadow-[0_14px_34px_rgba(2,6,23,0.6)] backdrop-blur-xl`}
    >
      <div className="flex items-start gap-2.5">
        <img
          src={MASCOT_MOOD_SRC[message.mood]}
          alt=""
          width={32}
          height={32}
          className={`${
            isCompact ? "h-7 w-7" : "h-9 w-9"
          } shrink-0 rounded-full object-cover object-top ring-2 ring-[#22D3EE]/60 bg-[#111A38]`}
          draggable={false}
        />

        <p
          className={`flex-1 ${
            isCompact ? "text-xs leading-snug" : "text-[12.5px] leading-relaxed"
          } font-medium text-slate-100`}
        >
          {message.text}
        </p>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Fechar balão da Ella"
          className="!min-h-0 -mr-1 -mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {message.showActions && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-11">
          <Link
            to={destination}
            className="!min-h-0 inline-flex items-center justify-center rounded-full bg-[#7C3AED] px-3 py-1.5 text-[11px] font-bold text-white shadow-md transition hover:bg-[#8B5CF6] active:scale-95"
          >
            Perguntar à Ella
          </Link>

          {showProductsAction && onShowProducts && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onShowProducts();
              }}
              className="!min-h-0 inline-flex items-center justify-center rounded-full border border-[#22D3EE]/40 bg-[#22D3EE]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#22D3EE] transition hover:bg-[#22D3EE]/25"
            >
              Ver destaques 🎁
            </button>
          )}

          {tipsMuted ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUnmuteTips();
              }}
              className="!min-h-0 inline-flex items-center justify-center rounded-full border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/20"
            >
              Ativar dicas
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onMuteTips();
              }}
              className="!min-h-0 inline-flex items-center justify-center rounded-full border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              Parar dicas
            </button>
          )}
        </div>
      )}

      <span
        aria-hidden="true"
        className={`pointer-events-none absolute ${tailVerticalClass} ${tailHorizontalClass} h-3 w-3 rotate-45 border-[#8B5CF6]/50 bg-[#1B1140]/95`}
      />
    </div>
  );
}
