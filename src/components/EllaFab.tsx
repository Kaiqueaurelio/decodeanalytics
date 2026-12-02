import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { EllaAvatar } from "./EllaAvatar";
import { EllaSpeechBubble, type BubblePlacement } from "./ella-mascot/EllaSpeechBubble";
import { resolveMascotState, stateToPoseAsset } from "./ella-mascot/controller";
import {
  DRAG_QUIPS,
  LAND_QUIPS,
  MASCOT_MOOD_SRC,
  MASCOT_POSE_SRC,
  SHAKE_QUIPS,
  TAP_QUIPS,
  getContextualTips,
  type MascotMessage,
  type MascotPose,
} from "./ella-mascot/tips";

type EllaFabProps = {
  audience?: "public" | "staff";
};

type Position = { left: number; top: number };

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  lastDir: number;
  flipCount: number;
  flipWindowStart: number;
  left: number;
  top: number;
  moved: boolean;
  shaken: boolean;
};

const EDGE_GAP = 12;
const DEFAULT_WIDTH = 80;
const DEFAULT_HEIGHT = 140;
const TIPS_MUTED_KEY = "ella-mascot-tips-muted-v1";

function pickRandom<T>(items: T[], lastIndexRef?: { current: number }): T {
  if (items.length <= 1) return items[0];
  let idx = Math.floor(Math.random() * items.length);
  if (lastIndexRef && idx === lastIndexRef.current) {
    idx = (idx + 1) % items.length;
  }
  if (lastIndexRef) lastIndexRef.current = idx;
  return items[idx];
}

export function EllaFab({ audience = "public" }: EllaFabProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const destination = audience === "staff" ? "/ella" : "/assistente";
  const storageKey = `ella-mascot-pos-v3-${audience}`;

  const [position, setPosition] = useState<Position | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [tiltDeg, setTiltDeg] = useState(0);
  const [pose, setPose] = useState<MascotPose>("idle");
  const [bubble, setBubble] = useState<MascotMessage | null>(null);
  const [tipsMuted, setTipsMuted] = useState(false);
  const [mascotImgFailed, setMascotImgFailed] = useState(false);
  const [placement, setPlacement] = useState<BubblePlacement>(() => ({
    vertical: "above",
    horizontal: audience === "public" ? "right" : "left",
  }));

  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const didDragRef = useRef(false);
  const tipIndexRef = useRef(0);
  const dragQuipIndexRef = useRef(-1);
  const landQuipIndexRef = useRef(-1);
  const tapQuipIndexRef = useRef(-1);

  const poseResetTimer = useRef<number | null>(null);
  const bubbleHideTimer = useRef<number | null>(null);
  const resetDragClickTimer = useRef<number | null>(null);

  const contextualTips = useMemo(() => getContextualTips(audience, pathname), [audience, pathname]);

  const clearTimer = (ref: { current: number | null }) => {
    if (ref.current !== null) {
      window.clearTimeout(ref.current);
      ref.current = null;
    }
  };

  const getMascotBounds = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    return {
      width: rect?.width && rect.width > 20 ? rect.width : DEFAULT_WIDTH,
      height: rect?.height && rect.height > 20 ? rect.height : DEFAULT_HEIGHT,
    };
  }, []);

  const clampPosition = useCallback(
    (left: number, top: number, width?: number, height?: number): Position => {
      const bounds = width && height ? { width, height } : getMascotBounds();
      return {
        left: Math.max(EDGE_GAP, Math.min(left, window.innerWidth - bounds.width - EDGE_GAP)),
        top: Math.max(EDGE_GAP, Math.min(top, window.innerHeight - bounds.height - EDGE_GAP)),
      };
    },
    [getMascotBounds],
  );

  const syncBubblePlacement = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || typeof window === "undefined") return;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    setPlacement({
      vertical: centerY < window.innerHeight * 0.42 ? "below" : "above",
      horizontal: centerX > window.innerWidth * 0.5 ? "left" : "right",
    });
  }, []);

  const showBubbleMessage = useCallback(
    (next: Omit<MascotMessage, "id">, autoHideMs?: number) => {
      clearTimer(bubbleHideTimer);
      syncBubblePlacement();
      setBubble({ ...next, id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` });
      if (autoHideMs && autoHideMs > 0) {
        bubbleHideTimer.current = window.setTimeout(() => {
          setBubble(null);
          bubbleHideTimer.current = null;
        }, autoHideMs);
      }
    },
    [syncBubblePlacement],
  );

  const schedulePoseReset = useCallback((ms: number) => {
    clearTimer(poseResetTimer);
    poseResetTimer.current = window.setTimeout(() => {
      setPose("idle");
      poseResetTimer.current = null;
    }, ms);
  }, []);

  // Load persisted position, mute preference & preload sprites
  useEffect(() => {
    try {
      const muted = localStorage.getItem(TIPS_MUTED_KEY);
      if (muted === "1") setTipsMuted(true);

      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Position;
        if (Number.isFinite(parsed.left) && Number.isFinite(parsed.top)) {
          setPosition(clampPosition(parsed.left, parsed.top));
        }
      }
    } catch {
      // Storage may be unavailable in restricted contexts.
    }

    const preloadTimer = window.setTimeout(() => {
      const urls = [...Object.values(MASCOT_POSE_SRC), ...Object.values(MASCOT_MOOD_SRC)];
      urls.forEach((src) => {
        const img = new Image();
        img.src = src;
      });
    }, 800);

    const handleResize = () => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        setPosition((curr) =>
          curr ? clampPosition(curr.left, curr.top, rect.width, rect.height) : curr,
        );
      }
      syncBubblePlacement();
    };

    window.addEventListener("resize", handleResize);
    return () => {
      window.clearTimeout(preloadTimer);
      window.removeEventListener("resize", handleResize);
      clearTimer(poseResetTimer);
      clearTimer(bubbleHideTimer);
      clearTimer(resetDragClickTimer);
    };
  }, [storageKey, clampPosition, syncBubblePlacement]);

  // Keep bubble placement synced whenever position changes
  useEffect(() => {
    syncBubblePlacement();
  }, [position, pathname, syncBubblePlacement]);

  // Proactive contextual tips (when unmuted and idle)
  useEffect(() => {
    if (pathname === destination || tipsMuted) return;

    const showTip = () => {
      if (dragRef.current) return;
      const tip = contextualTips[tipIndexRef.current % contextualTips.length];
      tipIndexRef.current += 1;
      if (tip.pose && tip.pose !== "idle") {
        setPose(tip.pose);
        schedulePoseReset(1600);
      }
      showBubbleMessage(tip, 11000);
    };

    const initialTimer = window.setTimeout(showTip, 3800);
    const interval = window.setInterval(showTip, 34000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [pathname, destination, tipsMuted, contextualTips, showBubbleMessage, schedulePoseReset]);

  // Subtle idle animation micro-actions so Ella feels alive
  useEffect(() => {
    if (pathname === destination || isDragging) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const idleInterval = window.setInterval(() => {
      if (dragRef.current) return;
      setPose((current) => {
        if (current !== "idle") return current;
        const next: MascotPose = Math.random() > 0.38 ? "walk" : "jump";
        schedulePoseReset(next === "walk" ? 1700 : 850);
        return next;
      });
    }, 15000);

    return () => window.clearInterval(idleInterval);
  }, [pathname, isDragging, schedulePoseReset]);

  if (pathname === destination) return null;

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    clearTimer(resetDragClickTimer);
    clearTimer(poseResetTimer);
    didDragRef.current = false;

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastTime: performance.now(),
      lastDir: 0,
      flipCount: 0,
      flipWindowStart: performance.now(),
      left: rect.left,
      top: rect.top,
      moved: false,
      shaken: false,
    };

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture may be unsupported in some embedded browsers.
    }
  }

  function moveDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const totalDx = event.clientX - drag.startX;
    const totalDy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(totalDx, totalDy) < 6) return;

    event.preventDefault();
    const now = performance.now();
    const dt = Math.max(8, now - drag.lastTime);
    const stepDx = event.clientX - drag.lastX;
    const stepDy = event.clientY - drag.lastY;
    const speedPxPerMs = Math.hypot(stepDx, stepDy) / dt;
    const vx = (stepDx / dt) * 16; // normalized px per frame

    if (!drag.moved) {
      drag.moved = true;
      didDragRef.current = true;
      setIsDragging(true);
      const quip = pickRandom(DRAG_QUIPS, dragQuipIndexRef);
      const nextState = resolveMascotState({ isDragging: true, dragSpeedPxPerMs: speedPxPerMs });
      setPose(stateToPoseAsset(nextState));
      showBubbleMessage(quip);
    } else if (!drag.shaken) {
      const nextState = resolveMascotState({ isDragging: true, dragSpeedPxPerMs: speedPxPerMs });
      setPose(stateToPoseAsset(nextState));
    }

    // Detect playful rapid horizontal shaking
    const dir = Math.abs(stepDx) > 2 ? Math.sign(stepDx) : 0;
    if (dir !== 0 && dir !== drag.lastDir) {
      if (now - drag.flipWindowStart > 750) {
        drag.flipCount = 1;
        drag.flipWindowStart = now;
      } else {
        drag.flipCount += 1;
      }
      drag.lastDir = dir;
      if (drag.flipCount >= 4 && !drag.shaken) {
        drag.shaken = true;
        const shakeQuip = pickRandom(SHAKE_QUIPS);
        setPose(shakeQuip.pose ?? "crouch");
        showBubbleMessage(shakeQuip);
      }
    }

    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastTime = now;

    const nextTilt = Math.max(-18, Math.min(18, vx * 0.9));
    setTiltDeg(nextTilt);

    const rect = containerRef.current?.getBoundingClientRect();
    setPosition(clampPosition(drag.left + totalDx, drag.top + totalDy, rect?.width, rect?.height));
  }

  function finishDrag(event?: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (event && drag && event.pointerId !== drag.pointerId) return;

    if (drag?.moved) {
      setIsDragging(false);
      setTiltDeg(0);

      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const next = clampPosition(rect.left, rect.top, rect.width, rect.height);
        setPosition(next);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Non-fatal if storage is blocked.
        }
      }

      setPose("crouch");
      schedulePoseReset(560);
      const landQuip = pickRandom(LAND_QUIPS, landQuipIndexRef);
      showBubbleMessage(landQuip, 3200);

      resetDragClickTimer.current = window.setTimeout(() => {
        didDragRef.current = false;
        resetDragClickTimer.current = null;
      }, 320);
    }

    dragRef.current = null;
  }

  function suppressClickIfDragged(event: React.MouseEvent) {
    if (didDragRef.current) {
      event.preventDefault();
      event.stopPropagation();
      didDragRef.current = false;
      clearTimer(resetDragClickTimer);
    }
  }

  function handleMascotTap(event: React.MouseEvent<HTMLButtonElement>) {
    if (didDragRef.current) {
      suppressClickIfDragged(event);
      return;
    }
    const quip = pickRandom(TAP_QUIPS, tapQuipIndexRef);
    setPose(quip.pose ?? "jump");
    schedulePoseReset(1300);
    showBubbleMessage(quip, 9000);
  }

  function handleMuteTips() {
    setTipsMuted(true);
    setBubble(null);
    clearTimer(bubbleHideTimer);
    try {
      localStorage.setItem(TIPS_MUTED_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  }

  function handleUnmuteTips() {
    setTipsMuted(false);
    try {
      localStorage.removeItem(TIPS_MUTED_KEY);
    } catch {
      // Ignore storage errors.
    }
    const tip = contextualTips[0];
    if (tip) showBubbleMessage(tip, 9000);
  }

  const badgeSideClass = placement.horizontal === "left" ? "-left-3" : "-right-3";

  return (
    <div
      ref={containerRef}
      className="fixed z-[9999] touch-none select-none"
      style={{
        ...(position
          ? { left: position.left, top: position.top }
          : {
              bottom:
                audience === "public"
                  ? "calc(env(safe-area-inset-bottom) + 1.25rem)"
                  : "calc(env(safe-area-inset-bottom) + 5.25rem)",
              ...(audience === "public"
                ? { left: "calc(env(safe-area-inset-left) + 1rem)" }
                : { right: "calc(env(safe-area-inset-right) + 1rem)" }),
            }),
        cursor: isDragging ? "grabbing" : "grab",
        touchAction: "none",
        userSelect: "none",
        transition: isDragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      {bubble && (
        <EllaSpeechBubble
          message={bubble}
          destination={destination}
          placement={placement}
          tipsMuted={tipsMuted}
          onDismiss={() => {
            clearTimer(bubbleHideTimer);
            setBubble(null);
          }}
          onMuteTips={handleMuteTips}
          onUnmuteTips={handleUnmuteTips}
        />
      )}

      <div
        className="relative"
        style={{
          transform: `rotate(${tiltDeg.toFixed(1)}deg) scale(${isDragging ? 1.06 : 1})`,
          transition: isDragging
            ? "transform 90ms linear"
            : "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)",
          transformOrigin: "center bottom",
        }}
      >
        {/* Ground shadow beneath Ella's sneakers */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/45 blur-[4px] transition-all duration-300 ${
            isDragging || pose === "jump" ? "h-2 w-10 opacity-30" : "h-2.5 w-14 opacity-55"
          }`}
        />

        {/* Interactive mascot body (tap for reaction / drag to move) */}
        <button
          type="button"
          onClick={handleMascotTap}
          aria-label="Interagir com a mascote Ella"
          title="Arraste-me ou toque para falar com a Ella"
          className="!min-h-0 relative block h-[122px] w-[70px] cursor-grab active:cursor-grabbing rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] sm:h-[144px] sm:w-[82px]"
        >
          {!mascotImgFailed ? (
            <img
              src={MASCOT_POSE_SRC[pose]}
              alt="Mascote Ella Ribeiro"
              onError={() => setMascotImgFailed(true)}
              draggable={false}
              className={`ella-pose-${pose} pointer-events-none h-full w-full object-contain object-bottom drop-shadow-[0_8px_16px_rgba(2,6,23,0.45)]`}
            />
          ) : (
            <div className="grid h-full w-full place-items-end justify-center pb-2">
              <EllaAvatar
                size={58}
                alt="Avatar de Ella — Assistente Virtual"
                ringClassName="ring-2 ring-[#22D3EE]"
              />
            </div>
          )}
        </button>

        {/* Attached circular chat trigger badge with online dot */}
        <Link
          to={destination}
          onClick={suppressClickIfDragged}
          aria-label="Abrir Ella — Atendimento Decode Analytics"
          title={audience === "public" ? "Fale com a Ella" : "Assistente Ella"}
          className={`absolute top-0 ${badgeSideClass} z-10 block rounded-full transition-transform hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#22D3EE]/50`}
          draggable={false}
        >
          <div className="relative flex items-center justify-center rounded-full bg-gradient-to-tr from-[#087CF0] via-[#22D3EE] to-[#7138F5] p-[2px] shadow-[0_6px_18px_rgba(8,124,240,0.55)]">
            <EllaAvatar
              size={34}
              alt="Avatar de Ella — Assistente Virtual"
              ringClassName="ring-2 ring-[#0B1026]"
              className="rounded-full"
              loading="eager"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-[#087CF0] text-white shadow ring-2 ring-[#0B1026]"
            >
              <MessageCircle className="h-2.5 w-2.5" />
            </span>
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0B1026]"
            >
              <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 opacity-60" />
            </span>
          </div>
        </Link>
      </div>
    </div>
  );
}
