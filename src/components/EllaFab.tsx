import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { EllaAvatar } from "./EllaAvatar";
import { MascotMotion } from "./mascot/MascotMotion";
import { useMascotInteractions } from "./mascot/useMascotInteractions";
import { clampMascot } from "./mascot/mascot-controller";
import type { MascotContext, Position } from "./mascot/mascot-controller";
import { MASCOT_POSES, preloadMascotPoses } from "./mascot/mascot-assets";
import { pickPose } from "./mascot/mascot-pose";
import type { DragMotion } from "./mascot/mascot-pose";

type EllaFabProps = {
  audience?: "public" | "staff";
  /** Only pass an actual, locally observed outcome. No global synthetic events. */
  context?: MascotContext;
};
type DragState = {
  pointerId: number;
  x: number;
  y: number;
  left: number;
  top: number;
  moved: boolean;
};

export function EllaFab({ audience = "public", context }: EllaFabProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const loading = useRouterState({ select: (state) => state.status === "pending" });
  const destination = audience === "staff" ? "/ella" : "/assistente";
  const [position, setPosition] = useState<Position | null>(null);
  const [mascotFailed, setMascotFailed] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [motion, setMotion] = useState<DragMotion | null>(null);
  const [blinking, setBlinking] = useState(false);
  const lastMoveRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const loadedOnceRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const didDragRef = useRef(false);
  const resetDragClickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const storageKey = `decode-mascot-pos-v3-${audience}`;
  const enabled = pathname !== destination;
  const interactions = useMascotInteractions({
    target: bubbleRef,
    audience,
    pathname,
    loading,
    context,
    enabled,
  });

  const clampPosition = useCallback(
    (left: number, top: number, width?: number, height?: number): Position => {
      const rect = bubbleRef.current?.getBoundingClientRect();
      const viewport = window.visualViewport;
      const mobile = window.innerWidth < 640;
      const safeBottom =
        parseFloat(
          bubbleRef.current
            ? getComputedStyle(bubbleRef.current).getPropertyValue("--mascot-safe-bottom")
            : "0",
        ) || 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      return clampMascot(
        { left, top },
        { width: width ?? rect?.width ?? 96, height: height ?? rect?.height ?? 178 },
        {
          width: (viewport?.width ?? window.innerWidth) + (viewport?.offsetLeft ?? 0),
          height: (viewport?.height ?? window.innerHeight) + viewportTop,
          top:
            viewportTop + (mobile && audience === "public" && window.innerHeight > 540 ? 204 : 84),
          bottom: (mobile ? 104 : 88) + safeBottom,
          left: (viewport?.offsetLeft ?? 0) + 16,
          right: 16,
        },
      );
    },
    [audience],
  );

  useEffect(() => {
    if (!enabled) return;
    let next: Position | null = null;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (
          parsed &&
          typeof parsed === "object" &&
          "left" in parsed &&
          "top" in parsed &&
          typeof parsed.left === "number" &&
          typeof parsed.top === "number" &&
          Number.isFinite(parsed.left) &&
          Number.isFinite(parsed.top)
        )
          next = clampPosition(parsed.left, parsed.top);
      }
    } catch {
      /* Storage is optional. */
    }
    const rect = bubbleRef.current?.getBoundingClientRect();
    setPosition(
      next ?? (rect ? clampPosition(rect.left, rect.top, rect.width, rect.height) : null),
    );
    const keepInViewport = () => {
      const currentRect = bubbleRef.current?.getBoundingClientRect();
      if (currentRect)
        setPosition(
          clampPosition(currentRect.left, currentRect.top, currentRect.width, currentRect.height),
        );
    };
    window.addEventListener("resize", keepInViewport);
    window.visualViewport?.addEventListener("resize", keepInViewport);
    window.visualViewport?.addEventListener("scroll", keepInViewport);
    return () => {
      window.removeEventListener("resize", keepInViewport);
      window.visualViewport?.removeEventListener("resize", keepInViewport);
      window.visualViewport?.removeEventListener("scroll", keepInViewport);
      clearTimeout(resetDragClickTimer.current);
      dragRef.current = null;
    };
  }, [storageKey, clampPosition, enabled, mascotFailed]);

  useEffect(() => {
    if (enabled) preloadMascotPoses();
  }, [enabled]);

  useEffect(() => {
    if (!interactions.active || interactions.reduced || interactions.state !== "idle") return;
    let close: ReturnType<typeof setTimeout> | undefined;
    const open = setTimeout(
      () => {
        setBlinking(true);
        close = setTimeout(() => setBlinking(false), 180);
      },
      3500 + Math.random() * 3500,
    );
    return () => {
      clearTimeout(open);
      clearTimeout(close);
      setBlinking(false);
    };
  }, [interactions.active, interactions.reduced, interactions.state, blinking]);

  useEffect(() => {
    if (!interactions.active || interactions.reduced) setOffset({ x: 0, y: 0 });
  }, [interactions.active, interactions.reduced]);

  if (!enabled) return null;

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.pointerType === "mouse" && event.button !== 0) || !interactions.active) return;
    const rect = bubbleRef.current?.getBoundingClientRect();
    if (!rect) return;
    clearTimeout(resetDragClickTimer.current);
    didDragRef.current = false;
    lastMoveRef.current = { x: event.clientX, y: event.clientY, t: performance.now() };
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
      moved: false,
    };
    // Capture on the actual link so an ordinary tap retains native navigation.
    try {
      linkRef.current?.setPointerCapture(event.pointerId);
    } catch {
      /* Optional in embedded browsers. */
    }
  }

  function moveDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      if (event.pointerType !== "mouse" || interactions.reduced || !interactions.active) return;
      const rect = bubbleRef.current?.getBoundingClientRect();
      if (!rect) return;
      setOffset({
        x: Math.max(-3, Math.min(3, (event.clientX - rect.left - rect.width / 2) / 12)),
        y: Math.max(-1.5, Math.min(1.5, (event.clientY - rect.top - rect.height / 2) / 45)),
      });
      if (interactions.state === "idle") interactions.request("cursor-follow", 900);
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    didDragRef.current = true;
    setDragging(true);
    setOffset({ x: 0, y: 0 });
    interactions.drag();
    event.preventDefault();
    const now = performance.now();
    const last = lastMoveRef.current;
    if (last && now - last.t >= 16) {
      const mx = event.clientX - last.x;
      const my = event.clientY - last.y;
      const speed = (Math.hypot(mx, my) / (now - last.t)) * 1000;
      setMotion((prev) => ({
        speed: prev ? prev.speed * 0.6 + speed * 0.4 : speed,
        dx: mx,
        dy: my,
      }));
      lastMoveRef.current = { x: event.clientX, y: event.clientY, t: now };
    }
    const rect = bubbleRef.current?.getBoundingClientRect();
    setPosition(clampPosition(drag.left + dx, drag.top + dy, rect?.width, rect?.height));
  }

  function finishDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    lastMoveRef.current = null;
    setDragging(false);
    setMotion(null);
    if (drag.moved) {
      const rect = bubbleRef.current?.getBoundingClientRect();
      if (rect) {
        const next = clampPosition(rect.left, rect.top, rect.width, rect.height);
        setPosition(next);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          /* Session-only positioning still works. */
        }
      }
      interactions.release();
      resetDragClickTimer.current = setTimeout(() => {
        didDragRef.current = false;
        resetDragClickTimer.current = undefined;
      }, 350);
    }
  }

  function suppressClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (didDragRef.current) {
      event.preventDefault();
      event.stopPropagation();
      didDragRef.current = false;
      clearTimeout(resetDragClickTimer.current);
      return;
    }
    interactions.request("reaction", 650);
  }

  const side =
    position && position.left > window.innerWidth / 2
      ? "right"
      : audience === "staff" && !position
        ? "right"
        : "left";
  return (
    <div
      ref={bubbleRef}
      data-testid="ella-mascot"
      data-state={interactions.state}
      data-audience={audience}
      data-dragging={dragging}
      data-fallback={mascotFailed}
      data-active={interactions.active}
      className="mascot-fab group fixed z-40 touch-none select-none"
      style={
        position
          ? { left: position.left, top: position.top, right: "auto", bottom: "auto" }
          : undefined
      }
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onLostPointerCapture={finishDrag}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") interactions.request("hover", 2600);
      }}
      onPointerLeave={() => {
        setOffset({ x: 0, y: 0 });
      }}
      onFocus={() => interactions.request("hover", 2600)}
      onBlur={() => setOffset({ x: 0, y: 0 })}
    >
      <Link
        ref={linkRef}
        to={destination}
        onClick={suppressClick}
        aria-label="Abrir Ella — Atendimento Ella • Decode Analytics"
        aria-describedby={interactions.message ? `ella-mascot-message-${audience}` : undefined}
        className="mascot-link relative focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
        draggable={false}
      >
        <MascotMotion state={interactions.state} active={interactions.active} offset={offset}>
          {mascotFailed ? (
            <div className="rounded-full bg-primary p-0.5 shadow-md">
              <EllaAvatar
                size={56}
                alt="Avatar de Ella"
                ringClassName="ring-2 ring-background"
                className="rounded-full"
                loading="eager"
              />
            </div>
          ) : (
            <img
              src={MASCOT_POSES[pickPose(interactions.state, motion, { blinking, audience })]}
              alt="Ella Ribeiro, mascote do Decode Analytics"
              data-pose={pickPose(interactions.state, motion, { blinking, audience })}
              draggable={false}
              onLoad={() => {
                if (loadedOnceRef.current) return;
                loadedOnceRef.current = true;
                interactions.request("success", 900);
              }}
              onError={() => {
                setMascotFailed(true);
                interactions.request("error", 900);
              }}
              className="mascot-image"
            />
          )}
        </MascotMotion>
        <span
          aria-hidden="true"
          className="mascot-indicator grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground shadow-md ring-2 ring-background"
        >
          <MessageCircle className="h-4 w-4" />
        </span>
        <span
          aria-hidden="true"
          className="absolute right-2 top-3 h-3 w-3 rounded-full bg-success ring-2 ring-background"
        />
      </Link>
      {interactions.message && !dragging && (
        <span
          id={`ella-mascot-message-${audience}`}
          role="tooltip"
          className="mascot-bubble"
          data-side={side}
        >
          {interactions.message}
        </span>
      )}
    </div>
  );
}
