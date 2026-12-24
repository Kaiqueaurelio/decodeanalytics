import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { MessageCircle, Sparkles, X } from "lucide-react";
import { EllaAvatar } from "./EllaAvatar";
import { SantaHat } from "./ChristmasSnow";
import { christmasActive } from "@/lib/christmas";
import { useCompanyInfo } from "@/hooks/useCompanyInfo";
import { EllaSpeechBubble, type BubblePlacement } from "./ella-mascot/EllaSpeechBubble";
import {
  HARD_IMPACT_PX_S,
  bubbleAnchor,
  clampPatrolLeft,
  patrolPathIsClear,
  patrolSpotIsClear,
  easeInOutSine,
  easeOutCubic,
  gaitBob,
  gaitFrame,
  shadowForHeight,
  shouldDeferBubbleHide,
  spinFromThrow,
  springSettled,
  squashForImpact,
  stepPhysics,
  stepSpring,
  stretchForSpeed,
  throwVelocityFromSamples,
  type PhysicsBody,
  type SpringState,
} from "./ella-mascot/physics";
import {
  SUGGESTION_LIMITS,
  canSuggest,
  detectDevice,
  proximityLabel,
  suggestForDevice,
} from "@/lib/device-suggest";
import { waLink, brl } from "./storefront/tokens";
import {
  ELLA_FACE_SRC,
  FLYING_QUIP,
  GRAB_QUIP,
  HELD_HIGH_QUIP,
  IMPACT_QUIP,
  LAND_QUIPS,
  MASCOT_ESSENTIAL_POSES,
  MASCOT_MOOD_SRC,
  MASCOT_POSE_SRC,
  PERFECT_LAND_QUIP,
  POPULAR_MASCOT_PRODUCTS,
  SHAKE_QUIPS,
  THROW_AGAIN_QUIP,
  getContextualTips,
  type MascotMessage,
  type MascotPose,
} from "./ella-mascot/tips";

type MascotExpression = "normal" | "happy" | "cool" | "dizzy" | "scared" | "flying";

type EllaFabProps = {
  audience?: "public" | "staff";
};

type Position = { left: number; top: number };

/**
 * Estado de movimento fora do React: posição/rotação/squash são escritos
 * direto no DOM via transform (GPU), sem re-render por frame — é o que
 * mantém arrasto, arremesso e patrulha colados no dedo a 60fps.
 */
type Motion = {
  x: number;
  y: number;
  rotation: number;
  tilt: number;
  squashX: number;
  squashY: number;
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  vx: number;
  vy: number;
  smoothedSpeed: number;
  lastTime: number;
  lastDir: number;
  flipCount: number;
  flipWindowStart: number;
  left: number;
  top: number;
  moved: boolean;
  shaken: boolean;
  samples: Array<{ x: number; y: number; t: number }>;
  startedAt: number;
  heldHighShown: boolean;
};

const EDGE_GAP = 20;
const DEFAULT_WIDTH = 88;
const DEFAULT_HEIGHT = 144;
/**
 * Fundo do header fixo (logo/Buscar/carrinho/menu): retângulo evitado de
 * largura total perto do topo — na loja ele nasce abaixo da faixa de
 * anúncio (~36px), então o teto não é 0. A patrulha estaciona abaixo.
 */
function headerBottomOf(
  avoidRects: Array<{ left: number; top: number; right: number; bottom: number }>,
  viewportWidth: number,
): number {
  return avoidRects
    .filter((rect) => rect.top <= 64 && rect.right - rect.left >= viewportWidth * 0.8)
    .reduce((max, rect) => Math.max(max, rect.bottom), 0);
}

const TIPS_MUTED_KEY = "ella-mascot-tips-muted-v1";
const SUGGEST_OFF_KEY = "ella-suggest-off-v1";

type Spotlight = {
  id: string;
  name: string;
  category: string;
  badge: string;
  image: string;
  to: string;
  price?: number;
  reason?: string;
  /** Sugestão por aparelho ganha o botão de localização com consentimento. */
  askLocation?: boolean;
};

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
  const companyInfo = useCompanyInfo();
  const natal = christmasActive(companyInfo.christmasMode);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const destination = audience === "staff" ? "/ella" : "/assistente";
  const storageKey = `ella-mascot-pos-v3-${audience}`;

  const [position, setPosition] = useState<Position | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isThrowing, setIsThrowing] = useState(false);
  const [pose, setPose] = useState<MascotPose>("idle");
  const [idlePose, setIdlePose] = useState<MascotPose>("idle");
  const [bubble, setBubble] = useState<MascotMessage | null>(null);
  const [bubbleExiting, setBubbleExiting] = useState(false);
  const [showProducts, setShowProducts] = useState(false);
  const [spotlightProduct, setSpotlightProduct] = useState<Spotlight | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const [tipsMuted, setTipsMuted] = useState(false);
  // Modal aberto (classe real .decode-modal dos conteúdos Radix): a
  // mascote some em vez de cobrir formulário/botões do modal.
  const [modalOpen, setModalOpen] = useState(false);
  const [expression, setExpression] = useState<MascotExpression>("normal");
  const [mascotImgFailed, setMascotImgFailed] = useState(false);
  const [placement, setPlacement] = useState<BubblePlacement>(() => ({
    vertical: "above",
    horizontal: audience === "public" ? "right" : "left",
  }));

  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLSpanElement>(null);
  const motionRef = useRef<Motion>({ x: 16, y: 16, rotation: 0, tilt: 0, squashX: 1, squashY: 1 });
  const motionReadyRef = useRef(false);
  const placementRef = useRef<BubblePlacement>(placement);
  const bubbleWrapRef = useRef<HTMLDivElement>(null);
  const expressionScaleRef = useRef(1);
  const draggingScaleRef = useRef(1);
  const squashSpringXRef = useRef<SpringState>({ value: 1, velocity: 0 });
  const squashSpringYRef = useRef<SpringState>({ value: 1, velocity: 0 });
  const squashTargetRef = useRef({ x: 1, y: 1 });
  const tiltSpringRef = useRef<SpringState>({ value: 0, velocity: 0 });
  const tiltTargetRef = useRef(0);
  const springFrameRef = useRef<number | null>(null);
  const bubbleExitTimer = useRef<number | null>(null);
  const lastTipDismissedAtRef = useRef(0);
  const tapHandledAtRef = useRef(0);
  const dragRef = useRef<DragState | null>(null);
  const didDragRef = useRef(false);
  const tipIndexRef = useRef(0);
  const landQuipIndexRef = useRef(-1);
  const throwCountRef = useRef(0);
  const hardImpactRef = useRef(false);
  const impactQuipAtRef = useRef(0);
  const positionRef = useRef<Position | null>(null);
  const expressionTimer = useRef<number | null>(null);
  const heldHighTimer = useRef<number | null>(null);

  const poseResetTimer = useRef<number | null>(null);
  const bubbleHideTimer = useRef<number | null>(null);
  const resetDragClickTimer = useRef<number | null>(null);
  const throwFrameRef = useRef<number | null>(null);
  // Arremesso em andamento (só física, não patrulha): balão colado nela
  // e auto-hide adiado até o pouso.
  const throwingRef = useRef(false);
  const interactedRef = useRef(false);
  const suggestionsShownRef = useRef(0);
  const lastSuggestionAtRef = useRef(0);
  const suggestOffRef = useRef(false);

  const contextualTips = useMemo(() => getContextualTips(audience, pathname), [audience, pathname]);

  // Pose exibida: a expressão da brincadeira manda na foto (tonta =
  // agachada, segurada = assustada, subindo = salto, caindo = queda,
  // comemorando), sem deformar o rosto dela.
  const displayedPose: MascotPose =
    expression === "dizzy"
      ? "dizzy"
      : expression === "scared"
        ? "scared"
        : expression === "flying"
          ? pose === "falling"
            ? "falling"
            : "jump"
          : expression === "cool"
            ? "thumbs"
            : expression === "happy"
              ? "wave"
              : pose === "idle"
                ? idlePose
                : pose;

  // Troca de pose SEM crossfade: duas fotos sobrepostas (a anterior
  // saindo em opacidade sob a nova) criavam fantasma/dupla exposição e
  // silhueta escura nas transições. Agora é uma foto só por vez, com
  // micro-movimento de entrada em transform (GPU), opacidade sempre 1.

  const poseRef = useRef(pose);
  poseRef.current = pose;
  const bubbleRef = useRef(bubble);
  bubbleRef.current = bubble;

  const clearTimer = (ref: { current: number | null }) => {
    if (ref.current !== null) {
      window.clearTimeout(ref.current);
      ref.current = null;
    }
  };

  const getMascotBounds = useCallback(() => {
    const el = containerRef.current;
    return {
      width: el?.offsetWidth && el.offsetWidth > 20 ? el.offsetWidth : DEFAULT_WIDTH,
      height: el?.offsetHeight && el.offsetHeight > 20 ? el.offsetHeight : DEFAULT_HEIGHT,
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

  /**
   * Âncora do balão recalculada da posição atual do corpo a cada frame:
   * ele acompanha voo, quique e aterrissagem sem posição congelada, e o
   * lado só troca quando sairia da tela (histerese em bubbleAnchor).
   */
  const syncBubbleAnchor = useCallback(() => {
    const wrap = bubbleWrapRef.current;
    if (!wrap || typeof window === "undefined") return;
    const bounds = getMascotBounds();
    const anchor = bubbleAnchor(
      {
        x: motionRef.current.x,
        y: motionRef.current.y,
        width: bounds.width,
        height: bounds.height,
        // Cabeça girada: sem isso o balão ancorava no topo do container
        // e separava dela no voo (ela de lado, balão acima/à parte).
        rotationDeg: motionRef.current.rotation + motionRef.current.tilt,
        squashX: motionRef.current.squashX,
        squashY: motionRef.current.squashY,
      },
      { width: wrap.offsetWidth || 180, height: wrap.offsetHeight || 56 },
      { width: window.innerWidth, height: window.innerHeight },
      placementRef.current,
      // Segurada ou voando: colado nela, sem flip/clamp separando o balão.
      {
        glued: Boolean(dragRef.current?.moved) || throwingRef.current,
        avoid: Array.from(document.querySelectorAll<HTMLElement>("[data-ella-avoid]")).map((el) => {
          const rect = el.getBoundingClientRect();
          return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        }),
      },
    );
    wrap.style.transform = `translate3d(${anchor.x.toFixed(2)}px, ${anchor.y.toFixed(2)}px, 0)`;
    if (
      anchor.placement.vertical !== placementRef.current.vertical ||
      anchor.placement.horizontal !== placementRef.current.horizontal
    ) {
      placementRef.current = anchor.placement;
      setPlacement(anchor.placement);
    }
  }, [getMascotBounds]);

  /** Escreve o movimento direto no DOM: só transform/opacity (GPU). */
  const applyMotion = useCallback(() => {
    const motion = motionRef.current;
    const container = containerRef.current;
    if (container && motionReadyRef.current) {
      container.style.transform = `translate3d(${motion.x.toFixed(2)}px, ${motion.y.toFixed(2)}px, 0)`;
    }
    const inner = innerRef.current;
    if (inner) {
      const scale = expressionScaleRef.current * draggingScaleRef.current;
      inner.style.transform =
        `rotate(${(motion.tilt + motion.rotation).toFixed(2)}deg) ` +
        `scale(${(motion.squashX * scale).toFixed(4)}, ${(motion.squashY * scale).toFixed(4)})`;
    }
    const shadow = shadowRef.current;
    if (shadow && typeof window !== "undefined") {
      const bounds = getMascotBounds();
      const floorY = window.innerHeight - bounds.height - EDGE_GAP;
      const heightAbove = Math.max(0, floorY - motion.y);
      const { scale, opacity } = shadowForHeight(heightAbove);
      const shadowWidth = 56;
      shadow.style.transform =
        `translate3d(${(motion.x + bounds.width / 2 - shadowWidth / 2).toFixed(2)}px, ` +
        `${(floorY + bounds.height - 5).toFixed(2)}px, 0) scale(${scale.toFixed(3)}, 1)`;
      shadow.style.opacity = motionReadyRef.current ? opacity.toFixed(3) : "0";
    }
    positionRef.current = { left: motion.x, top: motion.y };
    syncBubbleAnchor();
  }, [getMascotBounds, syncBubbleAnchor]);

  const setMotionPosition = useCallback(
    (x: number, y: number) => {
      motionRef.current.x = x;
      motionRef.current.y = y;
      applyMotion();
    },
    [applyMotion],
  );

  /**
   * Loop das molas (squash + inclinação): roda só enquanto há energia,
   * com delta time real, e para sozinho quando assenta.
   */
  const kickSprings = useCallback(() => {
    if (springFrameRef.current !== null) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      squashSpringXRef.current = stepSpring(
        squashSpringXRef.current,
        squashTargetRef.current.x,
        dt,
        { stiffness: 210, damping: 17 },
      );
      squashSpringYRef.current = stepSpring(
        squashSpringYRef.current,
        squashTargetRef.current.y,
        dt,
        { stiffness: 210, damping: 17 },
      );
      tiltSpringRef.current = stepSpring(tiltSpringRef.current, tiltTargetRef.current, dt, {
        stiffness: 140,
        damping: 15,
      });
      motionRef.current.squashX = squashSpringXRef.current.value;
      motionRef.current.squashY = squashSpringYRef.current.value;
      motionRef.current.tilt = tiltSpringRef.current.value;
      applyMotion();
      const settled =
        springSettled(squashSpringXRef.current, squashTargetRef.current.x, 0.002) &&
        springSettled(squashSpringYRef.current, squashTargetRef.current.y, 0.002) &&
        springSettled(tiltSpringRef.current, tiltTargetRef.current, 0.05);
      if (settled) {
        springFrameRef.current = null;
        return;
      }
      springFrameRef.current = requestAnimationFrame(step);
    };
    springFrameRef.current = requestAnimationFrame(step);
  }, [applyMotion]);

  /** Achata no impacto e deixa a mola recuperar com elasticidade. */
  const applySquash = useCallback(
    (scaleX: number, scaleY: number) => {
      squashSpringXRef.current = { value: scaleX, velocity: 0 };
      squashSpringYRef.current = { value: scaleY, velocity: 0 };
      squashTargetRef.current = { x: 1, y: 1 };
      motionRef.current.squashX = scaleX;
      motionRef.current.squashY = scaleY;
      applyMotion();
      kickSprings();
    },
    [applyMotion, kickSprings],
  );

  const dismissBubble = useCallback(() => {
    clearTimer(bubbleHideTimer);
    if (bubbleExitTimer.current !== null) return;
    setBubbleExiting(true);
    bubbleExitTimer.current = window.setTimeout(() => {
      setBubble(null);
      setBubbleExiting(false);
      bubbleExitTimer.current = null;
    }, 190);
  }, []);

  const showBubbleMessage = useCallback(
    (next: Omit<MascotMessage, "id">, autoHideMs?: number) => {
      clearTimer(bubbleHideTimer);
      clearTimer(bubbleExitTimer);
      setBubbleExiting(false);
      setBubble({ ...next, id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` });
      if (autoHideMs && autoHideMs > 0) {
        const scheduleHide = (ms: number) => {
          bubbleHideTimer.current = window.setTimeout(() => {
            // Não some no meio do voo: adia até ela pousar.
            if (shouldDeferBubbleHide(throwingRef.current)) {
              scheduleHide(350);
              return;
            }
            bubbleHideTimer.current = null;
            dismissBubble();
          }, ms);
        };
        scheduleHide(autoHideMs);
      }
    },
    [dismissBubble],
  );

  /** Deslocamento curto e suave (teclado, idle) com easing, sem salto. */
  const animateMotionTo = useCallback(
    (targetX: number, targetY: number, durationMs = 520) => {
      if (throwFrameRef.current !== null) cancelAnimationFrame(throwFrameRef.current);
      const startX = motionRef.current.x;
      const startY = motionRef.current.y;
      const startTime = performance.now();
      const step = (now: number) => {
        if (dragRef.current) {
          throwFrameRef.current = null;
          setIsThrowing(false);
          return;
        }
        const t = Math.min(1, (now - startTime) / durationMs);
        const ease = easeOutCubic(t);
        setMotionPosition(startX + (targetX - startX) * ease, startY + (targetY - startY) * ease);
        if (t < 1) {
          throwFrameRef.current = requestAnimationFrame(step);
        } else {
          throwFrameRef.current = null;
          setIsThrowing(false);
        }
      };
      throwFrameRef.current = requestAnimationFrame(step);
    },
    [setMotionPosition],
  );

  /**
   * Depois do pouso (arremesso ou soltura), se ela parou sobre um CTA
   * marcado data-ella-avoid, desliza para o canto livre mais próximo —
   * nunca fica cobrindo "Explorar catálogo"/WhatsApp/nav.
   */
  const repositionOffCta = useCallback(() => {
    const bounds = getMascotBounds();
    const avoidRects = Array.from(document.querySelectorAll<HTMLElement>("[data-ella-avoid]")).map(
      (el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      },
    );
    if (avoidRects.length === 0) return;
    const current = { left: motionRef.current.x, top: motionRef.current.y };
    if (patrolSpotIsClear(current, bounds, avoidRects)) return;
    const margin = 22;
    // Logo abaixo do header fixo: ponto livre que sempre existe
    // no mobile (cantos do topo cobrem Buscar/carrinho/menu).
    const belowHeader = headerBottomOf(avoidRects, window.innerWidth) + margin;
    const candidates: Position[] = [
      { left: margin, top: window.innerHeight - bounds.height - margin },
      {
        left: window.innerWidth - bounds.width - margin,
        top: window.innerHeight - bounds.height - margin,
      },
      { left: margin, top: belowHeader },
      { left: window.innerWidth - bounds.width - margin, top: belowHeader },
      { left: margin, top: window.innerHeight / 2 - bounds.height / 2 },
      {
        left: window.innerWidth - bounds.width - margin,
        top: window.innerHeight / 2 - bounds.height / 2,
      },
    ];
    const clear = candidates
      .map((spot) => clampPosition(spot.left, spot.top, bounds.width, bounds.height))
      .filter((spot) => patrolSpotIsClear(spot, bounds, avoidRects))
      .sort(
        (a, b) =>
          Math.hypot(a.left - current.left, a.top - current.top) -
          Math.hypot(b.left - current.left, b.top - current.top),
      );
    if (clear.length === 0) return;
    animateMotionTo(clear[0].left, clear[0].top, 620);
    try {
      localStorage.setItem(storageKey, JSON.stringify(clear[0]));
    } catch {
      // Non-fatal if storage is blocked.
    }
  }, [animateMotionTo, clampPosition, getMascotBounds, storageKey]);

  const schedulePoseReset = useCallback((ms: number) => {
    clearTimer(poseResetTimer);
    poseResetTimer.current = window.setTimeout(() => {
      setPose("idle");
      poseResetTimer.current = null;
    }, ms);
  }, []);

  const prefersReducedMotion = useCallback(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  const setExpressionFor = useCallback((next: MascotExpression, ms?: number) => {
    clearTimer(expressionTimer);
    setExpression(next);
    if (ms && ms > 0) {
      expressionTimer.current = window.setTimeout(() => {
        setExpression("normal");
        expressionTimer.current = null;
      }, ms);
    }
  }, []);

  // Load persisted position, mute preference & preload sprites
  useEffect(() => {
    try {
      const muted = localStorage.getItem(TIPS_MUTED_KEY);
      if (muted === "1") setTipsMuted(true);

      const initMotion = (pos: Position) => {
        motionRef.current.x = pos.left;
        motionRef.current.y = pos.top;
        motionReadyRef.current = true;
        setPosition(pos);
        applyMotion();
      };
      const saved = audience === "staff" ? null : localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Position;
        if (Number.isFinite(parsed.left) && Number.isFinite(parsed.top)) {
          initMotion(clampPosition(parsed.left, parsed.top));
        }
      } else {
        // Initialize numeric coordinates immediately so first patrol/drag never jumps from CSS bottom/right
        const bounds = getMascotBounds();
        const initLeft = audience === "public" ? 16 : window.innerWidth - bounds.width - 16;
        // Nasce acima da navegação inferior/WhatsApp (nunca sobre CTA):
        // altura do mascote + barra inferior do celular + folga. No
        // desktop staff não tem barra inferior: canto com folga de 16px
        // (o efeito anti-cobertura desliza se cair sobre o cupom).
        const bottomReserve = audience === "staff" && window.innerWidth >= 1024 ? 16 : 84;
        const initTop = window.innerHeight - bounds.height - bottomReserve;
        initMotion(clampPosition(initLeft, initTop, bounds.width, bounds.height));
      }
    } catch {
      // Storage may be unavailable in restricted contexts.
    }

    // Posição salva pode nascer sobre um CTA ("Pedir orçamento"): valida
    // contra data-ella-avoid logo após montar (e de novo com o layout
    // assentado) e reposiciona para o canto livre mais próximo. Só antes
    // de qualquer interação/patrulha — nunca move ela debaixo do dedo.
    const validateInitialPosition = () => {
      if (interactedRef.current || dragRef.current || throwingRef.current) return;
      if (!motionReadyRef.current) return;
      const bounds = getMascotBounds();
      const avoidRects = Array.from(
        document.querySelectorAll<HTMLElement>("[data-ella-avoid]"),
      ).map((el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      });
      if (avoidRects.length === 0) return;
      const current = { left: motionRef.current.x, top: motionRef.current.y };
      if (patrolSpotIsClear(current, bounds, avoidRects)) return;
      const margin = 22;
      // Logo abaixo do header fixo: ponto livre que sempre existe
      // no mobile (cantos do topo cobrem Buscar/carrinho/menu).
      const belowHeader = headerBottomOf(avoidRects, window.innerWidth) + margin;
      const candidates: Position[] = [
        { left: margin, top: window.innerHeight - bounds.height - margin },
        {
          left: window.innerWidth - bounds.width - margin,
          top: window.innerHeight - bounds.height - margin,
        },
        { left: margin, top: belowHeader },
        { left: window.innerWidth - bounds.width - margin, top: belowHeader },
        { left: margin, top: window.innerHeight / 2 - bounds.height / 2 },
        {
          left: window.innerWidth - bounds.width - margin,
          top: window.innerHeight / 2 - bounds.height / 2,
        },
      ];
      const clear = candidates
        .map((spot) => clampPosition(spot.left, spot.top, bounds.width, bounds.height))
        .filter((spot) => patrolSpotIsClear(spot, bounds, avoidRects))
        .sort(
          (a, b) =>
            Math.hypot(a.left - current.left, a.top - current.top) -
            Math.hypot(b.left - current.left, b.top - current.top),
        );
      if (clear.length === 0) return;
      setMotionPosition(clear[0].left, clear[0].top);
      try {
        localStorage.setItem(storageKey, JSON.stringify(clear[0]));
      } catch {
        // Non-fatal if storage is blocked.
      }
    };
    const validateFrame = requestAnimationFrame(validateInitialPosition);
    const validateTimer = window.setTimeout(validateInitialPosition, 700);

    // Mobile-first: só o essencial (boas-vindas/arrasto/voo + rosto)
    // pré-carrega já; o repertório idle entra depois, em tempo ocioso,
    // e nunca em economia de dados/conexão lenta.
    const preloadTimer = window.setTimeout(() => {
      const essential = [
        ...MASCOT_ESSENTIAL_POSES.map((poseName) => MASCOT_POSE_SRC[poseName]),
        ELLA_FACE_SRC,
      ];
      essential.forEach((src) => {
        const img = new Image();
        img.decoding = "async";
        img.src = src;
      });
      const connection = (
        navigator as Navigator & {
          connection?: { saveData?: boolean; effectiveType?: string };
        }
      ).connection;
      if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
      const rest = Object.values(MASCOT_POSE_SRC).filter((src) => !essential.includes(src));
      const loadRest = () =>
        rest.forEach((src) => {
          const img = new Image();
          img.decoding = "async";
          img.src = src;
        });
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(loadRest, { timeout: 4000 });
      } else {
        window.setTimeout(loadRest, 2500);
      }
    }, 600);

    const handleResize = () => {
      const bounds = getMascotBounds();
      const next = clampPosition(
        motionRef.current.x,
        motionRef.current.y,
        bounds.width,
        bounds.height,
      );
      setMotionPosition(next.left, next.top);
    };

    window.addEventListener("resize", handleResize);
    return () => {
      cancelAnimationFrame(validateFrame);
      window.clearTimeout(validateTimer);
      window.clearTimeout(preloadTimer);
      window.removeEventListener("resize", handleResize);
      clearTimer(poseResetTimer);
      clearTimer(bubbleHideTimer);
      clearTimer(resetDragClickTimer);
      clearTimer(expressionTimer);
      clearTimer(heldHighTimer);
      clearTimer(bubbleExitTimer);
      if (throwFrameRef.current !== null) cancelAnimationFrame(throwFrameRef.current);
      if (springFrameRef.current !== null) cancelAnimationFrame(springFrameRef.current);
    };
  }, [storageKey, clampPosition, applyMotion, setMotionPosition, getMascotBounds, audience]);

  // Boas-vindas: ela acena ao chegar na página (pose do vídeo), antes
  // do repertório idle e das dicas.
  useEffect(() => {
    if (pathname === destination) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const timer = window.setTimeout(() => {
      if (!dragRef.current && throwFrameRef.current === null) {
        setPose("wave");
        schedulePoseReset(2600);
      }
    }, 900);
    return () => window.clearTimeout(timer);
    // Só na montagem/troca de rota.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, destination]);

  // Balão novo já nasce ancorado na posição atual dela, sem salto.
  useLayoutEffect(() => {
    if (bubble) applyMotion();
  }, [bubble, applyMotion]);

  // Enquanto o balão está aberto, a âncora é recalculada a cada frame de
  // animação — mesmo se o loop de movimento trocar de dono (arrasto ->
  // arremesso -> patrulha), o balão nunca fica no ponto de soltura.
  useEffect(() => {
    if (!bubble) return;
    let frame = requestAnimationFrame(function sync() {
      syncBubbleAnchor();
      frame = requestAnimationFrame(sync);
    });
    return () => cancelAnimationFrame(frame);
  }, [bubble, syncBubbleAnchor]);

  // Escala da expressão entra no transform sem re-render por frame.
  useEffect(() => {
    // Sem escala por expressão: o tamanho dela é o mesmo no centro e nas bordas.
    expressionScaleRef.current = 1;
    applyMotion();
  }, [expression, applyMotion]);

  useEffect(() => {
    draggingScaleRef.current = 1;
    applyMotion();
  }, [isDragging, applyMotion]);

  // Proactive contextual tips (when unmuted and idle)
  useEffect(() => {
    if (pathname === destination || tipsMuted) return;
    // Painel no celular/tablet: balão automático cobre gráfico/card.
    // Dica só quando ele interagir; na vitrine pública continua normal.
    if (audience === "staff" && window.innerWidth < 1024) return;

    const showTip = () => {
      if (dragRef.current || throwFrameRef.current !== null) return;
      // Respiro depois de fechar uma dica no ×: nada de reaparecer logo.
      if (Date.now() - lastTipDismissedAtRef.current < 60000) return;
      const tip = contextualTips[tipIndexRef.current % contextualTips.length];
      tipIndexRef.current += 1;
      // Dica/produto ela APRESENTA com a mão; dúvida, ela pensa.
      // Dica ela APRESENTA variando o gesto: mão estendida, apontando,
      // chamando (vem aqui) ou apresentando — sem repetir o mesmo.
      const presentPoses: MascotPose[] = ["invite", "point", "call", "present"];
      const tipPose: MascotPose =
        tip.mood === "thinking"
          ? "think"
          : tip.showActions
            ? presentPoses[tipIndexRef.current % presentPoses.length]
            : tip.pose && tip.pose !== "idle" && tip.pose !== "walk"
              ? tip.pose
              : "point";
      setPose(tipPose);
      schedulePoseReset(4200);
      showBubbleMessage(tip, 11000);
    };

    const initialTimer = window.setTimeout(showTip, 3800);
    const interval = window.setInterval(showTip, 34000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [audience, pathname, destination, tipsMuted, contextualTips, showBubbleMessage, schedulePoseReset]);

  // O cartão de destaque também tem tempo de vida: some sozinho em 12s
  // (sem cobrir a página por minutos) e entra no respiro das dicas.
  useEffect(() => {
    if (!spotlightProduct) return;
    const timer = window.setTimeout(() => {
      lastTipDismissedAtRef.current = Date.now();
      setSpotlightProduct(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [spotlightProduct]);

  // Idle vivo: parada, ela acena, pensa, apresenta e comemora em
  // intervalos naturais — nunca congelada, sem virar distração.
  // Primeira pose diferente em ~3s (antes eram 9-16s e a dica com balão
  // bloqueava tudo: ela ficava só mão na cintura a rodada inteira).
  useEffect(() => {
    if (pathname === destination) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    let timer: number | null = null;
    let cancelled = false;
    // Repertório idle da animação das 32 poses: neutra, sorriso, riso,
    // pensando, espera/entediada, perfume, coração, beijo, OK, duplo
    // joinha, chamada, dançando, girando, braços acima, sentada e
    // ajoelhada de descanso, despedida — saco embaralhado, sem repetir.
    const idlePoses: MascotPose[] = [
      "neutral",
      "smile",
      "laugh",
      "think",
      "bored",
      "perfume",
      "heart",
      "kiss",
      "ok",
      "thumbs",
      "call",
      "dance",
      "spin",
      "armsup",
      "sitting",
      "kneeling",
      "farewell",
      "wave",
      "present",
      "celebrate",
      "profile",
      "back",
      "invite",
      "point",
    ];
    // Saco embaralhado: repertório inteiro antes de repetir qualquer pose.
    let bag: MascotPose[] = [];
    const nextIdlePose = (): MascotPose => {
      if (bag.length === 0) {
        bag = [...idlePoses].sort(() => Math.random() - 0.5);
      }
      return bag.pop() as MascotPose;
    };
    // O repertório vive em idlePose (exibida sempre que pose === "idle"):
    // o relógio NUNCA é bloqueado por balão, dica ou patrulha, e não há
    // retorno à pose mão-na-cintura entre trocas — era isso que fazia o
    // idle parecer uma pose só (2,4s de pose + 5,5-9s de "idle").
    const schedule = (delayMs: number) => {
      timer = window.setTimeout(() => {
        if (cancelled) return;
        if (document.visibilityState !== "hidden") {
          setIdlePose(nextIdlePose());
        }
        schedule(4200 + Math.random() * 1400);
      }, delayMs);
    };
    schedule(2500);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [pathname, destination]);

  // Autonomous full-screen patrol: Ella roams freely across the entire viewport
  useEffect(() => {
    // No painel admin ela não patrulha: fica no canto (arrastável) e
    // nunca passeia sobre botões/formulários. Vitrine mantém a patrulha.
    if (
      audience === "staff" ||
      pathname === destination ||
      isDragging ||
      showProducts ||
      spotlightProduct ||
      bubble?.showActions
    )
      return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const patrolInterval = window.setInterval(() => {
      if (
        dragRef.current ||
        throwFrameRef.current !== null ||
        document.visibilityState === "hidden" ||
        !motionReadyRef.current
      ) {
        return;
      }
      const bounds = getMascotBounds();

      // Passeia pelas bordas e cantos, sempre 100% visível ao estacionar
      // e nunca sobre CTA/botão flutuante/navegação inferior marcados
      // com data-ella-avoid.
      const margin = 22;
      const avoidRects = Array.from(
        document.querySelectorAll<HTMLElement>("[data-ella-avoid]"),
      ).map((el) => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      });
      // Topo reservado ao header fixo (logo/Buscar/carrinho/menu): os
      // cantos superiores da patrulha ficam ABAIXO dele, nunca sobre os
      // controles. Header marcado data-ella-avoid entra no cálculo.
      const headerBottom = headerBottomOf(avoidRects, window.innerWidth);
      const topSpot = headerBottom > 0 ? headerBottom + margin : margin;
      const spots: Position[] = [
        { left: margin, top: topSpot },
        { left: window.innerWidth - bounds.width - margin, top: topSpot },
        { left: margin, top: window.innerHeight - bounds.height - margin },
        {
          left: window.innerWidth - bounds.width - margin,
          top: window.innerHeight - bounds.height - margin,
        },
        { left: margin, top: window.innerHeight * (0.25 + Math.random() * 0.5) },
        {
          left: window.innerWidth - bounds.width - margin,
          top: window.innerHeight * (0.25 + Math.random() * 0.5),
        },
        {
          left: window.innerWidth * (0.15 + Math.random() * 0.7),
          top: window.innerHeight - bounds.height - margin,
        },
      ];
      const startLeft = motionRef.current.x;
      const startTop = motionRef.current.y;
      // Alvo sempre longe o bastante: nada de pular o ciclo e ficar
      // parada em âncora por 20s esperando o próximo tick.
      const scored = spots
        .map((rawSpot) => {
          // 100% visível ao estacionar, inclusive nas bordas/cantos:
          // margem dos dois lados, nunca metade para fora da tela.
          const spot = {
            left: Math.max(
              margin,
              Math.min(
                clampPatrolLeft(rawSpot.left, bounds.width, window.innerWidth),
                window.innerWidth - bounds.width - margin,
              ),
            ),
            top: Math.max(
              margin,
              Math.min(rawSpot.top, window.innerHeight - bounds.height - margin),
            ),
          };
          return {
            spot,
            distance: Math.hypot(spot.left - startLeft, spot.top - startTop),
          };
        })
        .filter((entry) => patrolSpotIsClear(entry.spot, bounds, avoidRects));
      // E o caminho também: ela não atravessa por cima de WhatsApp,
      // CTA ou navegação inferior para chegar ao ponto de pausa.
      const pathClear = scored.filter((entry) =>
        patrolPathIsClear({ left: startLeft, top: startTop }, entry.spot, bounds, avoidRects),
      );
      // Sem caminho livre ela fica onde está: nunca atravessa por cima
      // de header/Buscar/carrinho/menu/CTA para chegar ao destino.
      if (pathClear.length === 0) return;
      const reachable = pathClear;
      const farSpots = reachable.filter((entry) => entry.distance >= 140);
      const chosen =
        farSpots.length > 0
          ? farSpots[Math.floor(Math.random() * farSpots.length)]
          : reachable.reduce((best, entry) => (entry.distance > best.distance ? entry : best));
      const target = chosen.spot;
      const distance = chosen.distance;
      if (distance < 60) return;
      // Velocidade de passeio (~280px/s andando, ~430 correndo): tempo
      // bastante para o ciclo de passo ficar nítido no deslocamento.
      const running = distance >= 520;
      const travelMs = Math.max(1100, Math.min(3800, (distance / (running ? 460 : 300)) * 1000));
      const lookMs = 350 + Math.random() * 400;
      const direction = Math.sign(target.left - startLeft) || 1;

      // Fase 1: pausa olhando ao redor (pose idle, inclinação leve).
      // Fase 2: antecipação (agacha/squash) e viagem com easing nas
      // pontas — acelera saindo, desacelera chegando, sem robô.
      setIsThrowing(true);
      // Olhando ao redor: acena, vira de perfil ou espia de costas
      // (poses do storyboard) antes de sair andando.
      const lookRoll = Math.random();
      setPose(
        lookRoll < 0.25
          ? "wave"
          : lookRoll < 0.45
            ? "profile"
            : lookRoll < 0.6
              ? "back"
              : lookRoll < 0.75
                ? "smile"
                : lookRoll < 0.85
                  ? "farewell"
                  : "idle",
      );
      tiltTargetRef.current = direction * 4;
      kickSprings();
      let phase: "look" | "travel" = "look";
      let phaseStart = performance.now();
      let lastNow = phaseStart;

      const stepPatrol = (now: number) => {
        if (dragRef.current) {
          setIsThrowing(false);
          tiltTargetRef.current = 0;
          kickSprings();
          throwFrameRef.current = null;
          return;
        }
        if (document.visibilityState === "hidden") {
          // Pausa sem salto: desloca o relógio da fase pelo tempo oculto.
          phaseStart += now - lastNow;
          lastNow = now;
          throwFrameRef.current = requestAnimationFrame(stepPatrol);
          return;
        }
        lastNow = now;
        const elapsed = now - phaseStart;

        if (phase === "look") {
          if (elapsed >= lookMs) {
            phase = "travel";
            phaseStart = now;
            tiltTargetRef.current = direction * 6;
            applySquash(1.05, 0.94);
            setPose(running ? "run" : "walk");
          }
          throwFrameRef.current = requestAnimationFrame(stepPatrol);
          return;
        }

        const t = Math.min(1, elapsed / travelMs);
        const ease = easeInOutSine(t);
        // Marcha sincronizada com a DISTÂNCIA andada (não com o relógio):
        // passo acelera junto com ela e para nas pontas do easing, sem
        // patinar nem trocar de pose a cada 240ms fixos.
        const travelled = distance * ease;
        const stride = running ? 68 : 48;
        const stepFrame = gaitFrame(travelled, stride);
        const stepPose: MascotPose = running
          ? stepFrame === 0
            ? "run"
            : "walk2"
          : stepFrame === 0
            ? "walk"
            : "walk2";
        if (poseRef.current !== stepPose) setPose(stepPose);
        const stepBob = gaitBob(travelled, stride, running ? 4.2 : 2.8) * Math.sin(t * Math.PI);
        // Inclinação acompanha a velocidade do easing (some nas pontas).
        const speedFactor = Math.sin(t * Math.PI);
        tiltTargetRef.current = direction * 5.5 * speedFactor;
        kickSprings();
        setMotionPosition(
          startLeft + (target.left - startLeft) * ease,
          startTop + (target.top - startTop) * ease - stepBob,
        );
        if (t < 1) {
          throwFrameRef.current = requestAnimationFrame(stepPatrol);
        } else {
          throwFrameRef.current = null;
          setIsThrowing(false);
          tiltTargetRef.current = 0;
          // Aterrissagem da patrulha: squash macio em vez de parada seca.
          applySquash(1.045, 0.955);
          setPose("crouch");
          schedulePoseReset(550);
        }
      };

      throwFrameRef.current = requestAnimationFrame(stepPatrol);
    }, 7500);

    return () => window.clearInterval(patrolInterval);
  }, [
    audience,
    pathname,
    destination,
    isDragging,
    showProducts,
    spotlightProduct,
    bubble,
    schedulePoseReset,
    getMascotBounds,
    setMotionPosition,
    applySquash,
    kickSprings,
  ]);

  /**
   * Ella PUXA O PRODUTO: corre para perto do centro, apresenta com
   * pose de convite/apresentando/apontando e o card entra junto dela.
   * Limites anti-spam em canSuggest (teto por visita, cooldown,
   * Parar dicas e "não mostrar de novo").
   */
  const presentSuggestion = useCallback(
    (product: Spotlight, headline: string): boolean => {
      if (dragRef.current || throwingRef.current) return false;
      if (
        !canSuggest({
          shownThisVisit: suggestionsShownRef.current,
          lastShownAt: lastSuggestionAtRef.current,
          now: Date.now(),
          tipsMuted,
          dismissedForever: suggestOffRef.current,
        })
      )
        return false;
      if (Date.now() - lastTipDismissedAtRef.current < 60000) return false;
      suggestionsShownRef.current += 1;
      lastSuggestionAtRef.current = Date.now();
      setLocationNote(null);
      const bounds = getMascotBounds();
      setPose("run");
      const nearCard = clampPosition(
        Math.min(window.innerWidth - bounds.width - EDGE_GAP, window.innerWidth * 0.5 + 170),
        window.innerHeight * 0.5 - bounds.height / 2,
        bounds.width,
        bounds.height,
      );
      animateMotionTo(nearCard.left, nearCard.top, 620);
      window.setTimeout(() => {
        const poses: MascotPose[] = ["invite", "present", "point", "call"];
        setPose(poses[Math.floor(Math.random() * poses.length)]);
        schedulePoseReset(5200);
        setSpotlightProduct(product);
        showBubbleMessage(
          { text: headline, mood: "celebrate", pose: "invite", showActions: false },
          9000,
        );
      }, 480);
      return true;
    },
    [
      tipsMuted,
      getMascotBounds,
      clampPosition,
      animateMotionTo,
      schedulePoseReset,
      showBubbleMessage,
    ],
  );

  // Sugestão por aparelho (LGPD-safe): detecção só no navegador do
  // visitante, nada sai do aparelho. Uma vez por visita, com atraso.
  useEffect(() => {
    if (audience !== "public" || pathname === destination || tipsMuted) return;
    try {
      if (localStorage.getItem(SUGGEST_OFF_KEY) === "1") {
        suggestOffRef.current = true;
        return;
      }
    } catch {
      // storage indisponível: segue sem persistir preferência
    }
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "hidden") return;
      const nav = navigator as Navigator & {
        userAgentData?: { platform?: string };
        connection?: { effectiveType?: string };
      };
      const device = detectDevice({
        userAgent: navigator.userAgent,
        platformHint: nav.userAgentData?.platform,
        maxTouchPoints: navigator.maxTouchPoints,
        screenWidth: window.screen?.width,
        language: navigator.language,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        connectionType: nav.connection?.effectiveType,
      });
      const suggestion = suggestForDevice(device);
      presentSuggestion(
        { ...suggestion, image: "", askLocation: true },
        `Olha, trouxe uma coisa pra você! 👀 Vi que você está no ${device.label}.`,
      );
    }, SUGGESTION_LIMITS.firstDelayMs);
    return () => window.clearTimeout(timer);
  }, [audience, pathname, destination, tipsMuted, presentSuggestion]);

  // Inactivity & product-hover engagement on public storefront
  useEffect(() => {
    if (audience !== "public" || pathname === destination) return;

    let idleTimer: number | null = null;
    let promptedThisVisit = false;

    const triggerIdleHelp = () => {
      if (promptedThisVisit || dragRef.current || tipsMuted) return;
      // Respiro: depois de fechar dica/cartão, nada de voltar logo.
      if (Date.now() - lastTipDismissedAtRef.current < 60000) return;
      promptedThisVisit = true;
      const randomProduct =
        POPULAR_MASCOT_PRODUCTS[Math.floor(Math.random() * POPULAR_MASCOT_PRODUCTS.length)];
      const bounds = getMascotBounds();

      // Ella goes to the right edge and pulls the product to the center
      setPose("run");
      const edge = clampPosition(
        window.innerWidth - bounds.width - EDGE_GAP,
        window.innerHeight * 0.5 - bounds.height / 2,
        bounds.width,
        bounds.height,
      );
      animateMotionTo(edge.left, edge.top, 460);

      window.setTimeout(() => {
        setPose("point");
        setSpotlightProduct(randomProduct);
        const center = clampPosition(
          Math.min(window.innerWidth - bounds.width - EDGE_GAP, window.innerWidth * 0.5 + 165),
          window.innerHeight * 0.5 - bounds.height / 2,
          bounds.width,
          bounds.height,
        );
        animateMotionTo(center.left, center.top, 620);
        showBubbleMessage(
          {
            text: "E aí, não escolheu nada ainda? Quer ajuda?",
            mood: "wink",
            pose: "present",
            showActions: true,
          },
          12000,
        );
        schedulePoseReset(1200);
      }, 420);
    };

    const resetIdleTimer = () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(triggerIdleHelp, 18000);
    };

    // Interesse por permanência: mouse/dedo parado sobre um produto
    // por alguns segundos = ela sugere aquele produto. Só comportamento
    // nesta página, sem rastrear identidade, com teto/cooldown.
    let dwellTimer: number | null = null;
    let dwellKey = "";
    const clearDwell = () => {
      if (dwellTimer !== null) window.clearTimeout(dwellTimer);
      dwellTimer = null;
      dwellKey = "";
    };
    const handleProductHover = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const card = target.closest<HTMLElement>("[data-ella-product]");
      if (!card) return;
      setPose((curr) => (curr === "idle" ? "present" : curr));
      schedulePoseReset(900);
      const name = card.dataset.ellaProductName || "";
      if (!name || dwellKey === name) return;
      clearDwell();
      dwellKey = name;
      dwellTimer = window.setTimeout(() => {
        dwellTimer = null;
        const price = Number(card.dataset.ellaProductPrice || 0);
        presentSuggestion(
          {
            id: `dwell-${name}`,
            name,
            category: card.dataset.ellaProductCategory || "Produto",
            badge: "Você estava olhando",
            image: card.dataset.ellaProductImage || "",
            to: card.dataset.ellaProductTo || "/produtos",
            price: price > 0 ? price : undefined,
            reason: "Você ficou olhando esse item — quer que eu te conte mais dele?",
          },
          "Talvez isso aqui seja pra você 👀",
        );
      }, SUGGESTION_LIMITS.dwellMs);
    };
    const handleProductLeave = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-ella-product]")) clearDwell();
    };

    resetIdleTimer();
    window.addEventListener("mousemove", resetIdleTimer, { passive: true });
    window.addEventListener("keydown", resetIdleTimer, { passive: true });
    window.addEventListener("scroll", resetIdleTimer, { passive: true });
    window.addEventListener("touchstart", resetIdleTimer, { passive: true });
    document.addEventListener("pointerover", handleProductHover, { passive: true });
    document.addEventListener("pointerout", handleProductLeave, { passive: true });
    document.addEventListener("focusin", handleProductHover, { passive: true });

    return () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      window.removeEventListener("mousemove", resetIdleTimer);
      window.removeEventListener("keydown", resetIdleTimer);
      window.removeEventListener("scroll", resetIdleTimer);
      window.removeEventListener("touchstart", resetIdleTimer);
      clearDwell();
      document.removeEventListener("pointerover", handleProductHover);
      document.removeEventListener("pointerout", handleProductLeave);
      document.removeEventListener("focusin", handleProductHover);
    };
  }, [
    audience,
    pathname,
    destination,
    tipsMuted,
    schedulePoseReset,
    showBubbleMessage,
    animateMotionTo,
    getMascotBounds,
    clampPosition,
    presentSuggestion,
  ]);

  // Regra de modal pela classe REAL: os conteúdos Radix (Dialog,
  // AlertDialog, Sheet, Drawer) carregam .decode-modal + data-state.
  // Não existe classe ".modal" neste app — seletor inventado nunca casava.
  useEffect(() => {
    const check = () => {
      setModalOpen(
        Boolean(
          document.querySelector(
            '.decode-modal[data-state="open"], [role="alertdialog"][data-state="open"]',
          ),
        ),
      );
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "class"],
    });
    return () => observer.disconnect();
  }, []);

  // Nunca estacionada sobre controle: se a posição atual sobrepõe
  // header/nav/cupom/CTA (data-ella-avoid) — layout que mudou, header
  // que expandiu ao voltar a rolagem, cupom sticky, resize — desliza
  // para o ponto livre mais próximo. Vale staff e vitrine; arrastando,
  // voando/patrulhando ou modal aberto: não mexe.
  useEffect(() => {
    const ensureClear = () => {
      if (dragRef.current || throwingRef.current || !motionReadyRef.current) return;
      if (document.querySelector('.decode-modal[data-state="open"]')) return;
      const bounds = getMascotBounds();
      const avoidRects = Array.from(document.querySelectorAll<HTMLElement>("[data-ella-avoid]"))
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        })
        .filter(
          (rect) =>
            rect.right > 0 &&
            rect.bottom > 0 &&
            rect.left < window.innerWidth &&
            rect.top < window.innerHeight,
        );
      if (avoidRects.length === 0) return;
      const current = { left: motionRef.current.x, top: motionRef.current.y };
      if (patrolSpotIsClear(current, bounds, avoidRects)) return;
      const margin = 16;
      const bottomReserve = window.innerWidth < 1024 ? 84 : margin;
      const anchor = {
        left: window.innerWidth - bounds.width - margin,
        top: window.innerHeight - bounds.height - bottomReserve,
      };
      const headerBottom = headerBottomOf(avoidRects, window.innerWidth);
      const xs = [
        margin,
        window.innerWidth * 0.3,
        window.innerWidth * 0.5,
        window.innerWidth * 0.7,
        anchor.left,
      ];
      // Grade densa: no mobile quase todo ponto cai sobre texto/CTA
      // evitado; sem varrer a altura ela ficava sobre o header.
      const ys = [
        headerBottom > 0 ? headerBottom + margin : 84,
        ...Array.from({ length: 8 }, (_, i) => window.innerHeight * (0.2 + i * 0.09)),
        anchor.top,
      ];
      const candidates = xs
        .flatMap((left) => ys.map((top) => ({ left, top })))
        .map((spot) => clampPosition(spot.left, spot.top, bounds.width, bounds.height))
        .filter((spot) => patrolSpotIsClear(spot, bounds, avoidRects))
        .sort((a, b) => {
          // Staff volta pro canto; vitrine desliza o mínimo possível.
          const target = audience === "staff" ? anchor : current;
          return (
            Math.hypot(a.left - target.left, a.top - target.top) -
            Math.hypot(b.left - target.left, b.top - target.top)
          );
        });
      if (candidates.length === 0) return;
      animateMotionTo(candidates[0].left, candidates[0].top, 520);
    };
    const first = window.setTimeout(ensureClear, 350);
    const interval = window.setInterval(ensureClear, 900);
    window.addEventListener("resize", ensureClear);
    window.addEventListener("scroll", ensureClear, { passive: true });
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      window.removeEventListener("resize", ensureClear);
      window.removeEventListener("scroll", ensureClear);
    };
  }, [audience, pathname, getMascotBounds, clampPosition, animateMotionTo]);

  // Checkout sem distração: no carrinho a mascote some (igual modal)
  // pra nunca cobrir Pagar agora/Finalizar/Esvaziar no celular.
  if (pathname === destination || (audience === "public" && pathname === "/carrinho")) return null;

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!motionReadyRef.current) return;
    interactedRef.current = true;

    clearTimer(resetDragClickTimer);
    clearTimer(poseResetTimer);
    if (throwFrameRef.current !== null) {
      cancelAnimationFrame(throwFrameRef.current);
      throwFrameRef.current = null;
      throwingRef.current = false;
      setIsThrowing(false);
      motionRef.current.rotation = 0;
      tiltTargetRef.current = 0;
      squashTargetRef.current = { x: 1, y: 1 };
      applyMotion();
      kickSprings();
    }
    didDragRef.current = false;

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      vx: 0,
      vy: 0,
      smoothedSpeed: 0,
      lastTime: performance.now(),
      lastDir: 0,
      flipCount: 0,
      flipWindowStart: performance.now(),
      left: motionRef.current.x,
      top: motionRef.current.y,
      moved: false,
      shaken: false,
      samples: [{ x: event.clientX, y: event.clientY, t: performance.now() }],
      startedAt: performance.now(),
      heldHighShown: false,
    };

    clearTimer(heldHighTimer);
    heldHighTimer.current = window.setTimeout(() => {
      const dragNow = dragRef.current;
      const pos = positionRef.current;
      if (dragNow?.moved && pos && pos.top < window.innerHeight * 0.28 && !dragNow.heldHighShown) {
        dragNow.heldHighShown = true;
        setExpressionFor("scared");
        showBubbleMessage(HELD_HIGH_QUIP, 3600);
      }
      heldHighTimer.current = null;
    }, 950);

    // Sem setPointerCapture aqui: capturar no pointerdown retargeta o
    // clique para o container e o toque simples nunca abre o chat.
    // A captura só acontece quando o arrasto de fato começa (moveDrag).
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
    const instantSpeed = Math.hypot(stepDx, stepDy) / dt;
    drag.smoothedSpeed = drag.smoothedSpeed * 0.72 + instantSpeed * 0.28;
    const vx = (stepDx / dt) * 16; // normalized px per frame

    drag.samples.push({ x: event.clientX, y: event.clientY, t: now });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 140) drag.samples.shift();

    if (!drag.moved) {
      drag.moved = true;
      didDragRef.current = true;
      try {
        containerRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture may be unsupported in some embedded browsers.
      }
      setIsDragging(true);
      setPose("scared");
      setExpressionFor("scared");
      showBubbleMessage(GRAB_QUIP, 2800);
    } else if (
      !drag.heldHighShown &&
      drag.top + totalDy < window.innerHeight * 0.22 &&
      now - drag.startedAt > 850
    ) {
      drag.heldHighShown = true;
      setExpressionFor("scared");
      showBubbleMessage(HELD_HIGH_QUIP, 3600);
    } else if (!drag.shaken && poseRef.current !== "scared") {
      // Segurada no ar ela fica assustada, perninhas penduradas.
      setPose("scared");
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
        setExpressionFor("dizzy", 2200);
        showBubbleMessage(shakeQuip);
      }
    }

    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.vx = vx;
    drag.vy = (stepDy / dt) * 16;
    drag.lastTime = now;

    // Inclinação e stretch acompanham a velocidade do gesto via mola,
    // e a posição vai direto para o transform: colada no dedo, sem lag.
    tiltTargetRef.current = Math.max(-14, Math.min(14, vx * 0.7));
    const stretch = stretchForSpeed(drag.smoothedSpeed * 650);
    squashTargetRef.current = { x: stretch.scaleX, y: stretch.scaleY };
    kickSprings();

    const bounds = getMascotBounds();
    const next = clampPosition(
      drag.left + totalDx,
      drag.top + totalDy,
      bounds.width,
      bounds.height,
    );
    setMotionPosition(next.left, next.top);
  }

  function finishDrag(event?: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (event && drag && event.pointerId !== drag.pointerId) return;
    clearTimer(heldHighTimer);

    if (drag?.moved) {
      setIsDragging(false);
      tiltTargetRef.current = 0;
      kickSprings();

      // Velocidade do arremesso suavizada das amostras recentes do gesto.
      const { vx, vy } = throwVelocityFromSamples(drag.samples);
      const speed = Math.hypot(vx, vy);
      const shouldThrow = speed > 420 && !prefersReducedMotion();

      if (shouldThrow) {
        throwCountRef.current += 1;
        hardImpactRef.current = false;
        throwingRef.current = true;
        setIsThrowing(true);
        setPose("jump");
        setExpressionFor("flying");
        showBubbleMessage(throwCountRef.current > 1 ? THROW_AGAIN_QUIP : FLYING_QUIP, 3000);

        const bounds = getMascotBounds();
        const physicsBounds = {
          minX: EDGE_GAP,
          maxX: Math.max(EDGE_GAP, window.innerWidth - bounds.width - EDGE_GAP),
          minY: EDGE_GAP,
          maxY: Math.max(EDGE_GAP, window.innerHeight - bounds.height - EDGE_GAP),
        };
        let body: PhysicsBody = {
          x: motionRef.current.x,
          y: motionRef.current.y,
          vx,
          vy,
          rotation: 0,
          angularVelocity: spinFromThrow(vx, vy),
        };
        let lastFrame = performance.now();

        const stepThrow = (now: number) => {
          if (document.visibilityState === "hidden") {
            // Pausa em aba de fundo sem salto de tempo ao voltar.
            lastFrame = now;
            throwFrameRef.current = requestAnimationFrame(stepThrow);
            return;
          }
          const dt = (now - lastFrame) / 1000;
          lastFrame = now;
          const result = stepPhysics(body, physicsBounds, dt);
          body = result.body;
          motionRef.current.x = body.x;
          motionRef.current.y = body.y;
          motionRef.current.rotation = body.rotation;
          // Stretch acompanha a velocidade do voo; impacto achata.
          const stretch = stretchForSpeed(Math.hypot(body.vx, body.vy));
          squashTargetRef.current = { x: stretch.scaleX, y: stretch.scaleY };
          kickSprings();
          applyMotion();
          // Subida = pulo, descida = CAINDO (braços abertos, cabelo
          // voando), com histerese no ápice para não piscar de pose:
          // só troca quando a velocidade vertical cruza ±220px/s.
          if (body.vy > 220 && poseRef.current !== "falling") setPose("falling");
          else if (body.vy < -220 && poseRef.current !== "jump") setPose("jump");

          if (result.impactSpeed > 140) {
            const axis = result.hitFloor ? "floor" : result.hitWall ? "wall" : "ceiling";
            const squash = squashForImpact(result.impactSpeed, axis);
            applySquash(squash.scaleX, squash.scaleY);
          }

          if (result.impactSpeed > HARD_IMPACT_PX_S) {
            hardImpactRef.current = true;
            if (now - impactQuipAtRef.current > 1600) {
              impactQuipAtRef.current = now;
              setExpressionFor("dizzy", 2400);
              showBubbleMessage(IMPACT_QUIP, 3400);
            }
          }

          if (!result.settled) {
            throwFrameRef.current = requestAnimationFrame(stepThrow);
            return;
          }

          throwFrameRef.current = null;
          throwingRef.current = false;
          setIsThrowing(false);
          motionRef.current.rotation = 0;
          squashTargetRef.current = { x: 1, y: 1 };
          applyMotion();
          setPose(hardImpactRef.current ? "impact" : "crouch");
          schedulePoseReset(hardImpactRef.current ? 1400 : 650);
          window.setTimeout(repositionOffCta, hardImpactRef.current ? 1500 : 800);
          if (hardImpactRef.current) {
            setExpressionFor("dizzy", 2600);
            // Frase do impacto (re)aparece colada nela no pouso, mesmo se
            // a do voo já tiver vencido durante os quiques.
            showBubbleMessage(IMPACT_QUIP, 3400);
          } else {
            setExpressionFor("cool", 3400);
            showBubbleMessage(PERFECT_LAND_QUIP, 3600);
          }
          try {
            localStorage.setItem(storageKey, JSON.stringify({ left: body.x, top: body.y }));
          } catch {
            // Non-fatal if storage is blocked.
          }
        };

        throwFrameRef.current = requestAnimationFrame(stepThrow);
      } else {
        const bounds = getMascotBounds();
        const next = clampPosition(
          motionRef.current.x,
          motionRef.current.y,
          bounds.width,
          bounds.height,
        );
        setMotionPosition(next.left, next.top);
        // Soltou devagar: aterrissagem macia com squash de mola.
        applySquash(1.05, 0.94);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Non-fatal if storage is blocked.
        }
        setPose("crouch");
        schedulePoseReset(560);
        window.setTimeout(repositionOffCta, 700);
        setExpressionFor("cool", 2600);
        const landQuip = pickRandom(LAND_QUIPS, landQuipIndexRef);
        showBubbleMessage(landQuip, 3200);
      }

      resetDragClickTimer.current = window.setTimeout(() => {
        didDragRef.current = false;
        resetDragClickTimer.current = null;
      }, 320);
    }

    // Toque sem arrastar abre o chat de forma confiável: navega já no
    // pointerup, sem depender do clique chegar ao botão/link (captura de
    // ponteiro e camadas do mascote já engoliram esse clique antes).
    if (drag && !drag.moved && event?.type === "pointerup") {
      tapHandledAtRef.current = performance.now();
      setExpressionFor("happy", 1200);
      void navigate({ to: destination });
    }

    dragRef.current = null;
  }

  function suppressClickIfDragged(event: React.MouseEvent) {
    if (performance.now() - tapHandledAtRef.current < 600) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (didDragRef.current) {
      event.preventDefault();
      event.stopPropagation();
      didDragRef.current = false;
      clearTimer(resetDragClickTimer);
    }
  }

  function handleMascotKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      dismissBubble();
      setShowProducts(false);
      setSpotlightProduct(null);
      return;
    }

    const step = 24;
    let dx = 0;
    let dy = 0;
    if (event.key === "ArrowLeft") dx = -step;
    else if (event.key === "ArrowRight") dx = step;
    else if (event.key === "ArrowUp") dy = -step;
    else if (event.key === "ArrowDown") dy = step;
    else return;

    event.preventDefault();
    const bounds = getMascotBounds();
    setPose((curr) => (curr === "walk" ? "walk2" : "walk"));
    schedulePoseReset(500);
    const next = clampPosition(
      motionRef.current.x + dx,
      motionRef.current.y + dy,
      bounds.width,
      bounds.height,
    );
    animateMotionTo(next.left, next.top, 300);
  }

  function handleMascotTap(event: React.MouseEvent<HTMLButtonElement>) {
    // Clique que vem logo depois do toque já tratado no pointerup.
    if (performance.now() - tapHandledAtRef.current < 600) return;
    if (didDragRef.current) {
      suppressClickIfDragged(event);
      return;
    }
    setExpressionFor("happy", 1200);
    void navigate({ to: destination });
  }

  function handleMuteTips() {
    setTipsMuted(true);
    lastTipDismissedAtRef.current = Date.now();
    dismissBubble();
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

  const badgeSideClass = placement.horizontal === "left" ? "-left-2" : "-right-2";

  return (
    <>
      {spotlightProduct && audience === "public" && (
        <div
          role="dialog"
          aria-label={`Sugestão da Ella: ${spotlightProduct.name}`}
          className="ella-pull-from-right fixed left-1/2 top-1/2 z-[9998] w-[min(300px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#22D3EE]/40 bg-[#0B1026]/95 p-3.5 text-slate-100 shadow-[0_20px_50px_rgba(2,6,23,0.75)] backdrop-blur-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#22D3EE]">
              <Sparkles className="h-3.5 w-3.5" />
              Ella separou pra você
            </span>
            <button
              type="button"
              onClick={() => {
                lastTipDismissedAtRef.current = Date.now();
                setSpotlightProduct(null);
              }}
              aria-label="Fechar sugestão de produto"
              className="!min-h-0 grid h-6 w-6 place-items-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {spotlightProduct.image ? (
            <img
              src={spotlightProduct.image}
              alt={spotlightProduct.name}
              className="h-32 w-full rounded-xl object-cover"
            />
          ) : null}
          <div className="mt-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#22D3EE]">
              {spotlightProduct.badge}
            </span>
            <h3 className="text-sm font-bold text-white">{spotlightProduct.name}</h3>
            {spotlightProduct.price ? (
              <p className="mt-0.5 text-base font-extrabold text-[#22D3EE]">
                {brl(spotlightProduct.price)}
              </p>
            ) : null}
            {spotlightProduct.reason ? (
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                {spotlightProduct.reason}
              </p>
            ) : null}
            {locationNote ? (
              <p className="mt-1 text-[11px] font-semibold text-emerald-300">{locationNote}</p>
            ) : spotlightProduct.askLocation ? (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => {
                    // Localização SÓ com consentimento do navegador;
                    // distância calculada aqui, coordenada nunca guardada
                    // nem enviada. Recusar não muda nada no site.
                    navigator.geolocation?.getCurrentPosition(
                      (pos) =>
                        setLocationNote(proximityLabel(pos.coords.latitude, pos.coords.longitude)),
                      () =>
                        setLocationNote(
                          "Sem problema! Atendemos on-line de Carapicuíba/SP para todo o Brasil.",
                        ),
                      { timeout: 8000, maximumAge: 600000 },
                    );
                  }}
                  className="!min-h-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:bg-white/20"
                >
                  📍 Usar minha localização para sugerir
                </button>
                <p className="mt-1 text-[9px] leading-snug text-slate-400">
                  Só com sua permissão, calculada no seu aparelho e nunca guardada (LGPD).
                </p>
              </div>
            ) : null}
            <div className="mt-3 flex items-center gap-2">
              <Link
                to={spotlightProduct.to as "/produtos"}
                onClick={() => {
                  lastTipDismissedAtRef.current = Date.now();
                  setSpotlightProduct(null);
                }}
                className="!min-h-0 inline-flex flex-1 items-center justify-center rounded-xl bg-gradient-to-r from-[#087CF0] via-[#22D3EE] to-[#7138F5] px-3 py-2 text-xs font-bold text-[#080C16] shadow-md transition hover:brightness-110"
              >
                Ver produto
              </Link>
              <a
                href={waLink(
                  `Olá! A Ella me sugeriu: ${spotlightProduct.name}${spotlightProduct.price ? ` (${brl(spotlightProduct.price)})` : ""}. Pode me passar mais detalhes?`,
                )}
                target="_blank"
                rel="noreferrer"
                className="!min-h-0 inline-flex items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-400/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-400/25"
              >
                WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  lastTipDismissedAtRef.current = Date.now();
                  setSpotlightProduct(null);
                }}
                className="!min-h-0 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/20"
              >
                Agora não
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                suggestOffRef.current = true;
                try {
                  localStorage.setItem(SUGGEST_OFF_KEY, "1");
                } catch {
                  // preferência só nesta visita
                }
                setSpotlightProduct(null);
              }}
              className="!min-h-0 mt-2 text-[10px] font-medium text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
            >
              Não mostrar sugestões de novo
            </button>
          </div>
        </div>
      )}

      {/* Sombra no chão: fica no piso enquanto ela voa (escala/opacidade
          pela altura), escrita direto no DOM junto com o movimento. */}
      <span
        ref={shadowRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 ${audience === "staff" ? "z-[29]" : "z-[9998]"} h-[10px] w-[56px] rounded-full bg-black blur-[5px] will-change-transform`}
        style={{ opacity: 0, visibility: modalOpen ? "hidden" : undefined }}
      />

      {/* Balão fora do container do corpo: a posição dele é escrita a
          cada frame a partir do mesmo motion (syncBubbleAnchor), então
          acompanha voo/quique/aterrissagem sem ficar para trás. */}
      {bubble && !modalOpen && (
        <div
          ref={bubbleWrapRef}
          className={`pointer-events-none fixed left-0 top-0 ${audience === "staff" ? "z-[31]" : "z-[10000]"} will-change-transform`}
        >
          <EllaSpeechBubble
            key={bubble.id}
            message={bubble}
            exiting={bubbleExiting}
            destination={destination}
            placement={placement}
            tipsMuted={tipsMuted}
            showProductsAction={audience === "public"}
            onShowProducts={() => {
              setShowProducts((prev) => !prev);
              // Comemorar mostrando destaques: dança/gira/braços acima.
              const celebratePoses: MascotPose[] = ["dance", "spin", "armsup", "celebrate"];
              setPose(celebratePoses[Math.floor(Math.random() * celebratePoses.length)]);
              schedulePoseReset(1600);
            }}
            onDismiss={() => {
              lastTipDismissedAtRef.current = Date.now();
              dismissBubble();
            }}
            onMuteTips={handleMuteTips}
            onUnmuteTips={handleUnmuteTips}
          />
        </div>
      )}

      <div
        ref={containerRef}
        data-throwing={isThrowing || undefined}
        className={`fixed left-0 top-0 ${audience === "staff" ? "z-[30]" : "z-[9999]"} touch-none select-none will-change-transform`}
        style={{
          // Sem transform no style do React: a posição é escrita direto
          // no DOM (applyMotion) e um re-render nunca a sobrescreve com
          // a posição inicial — era o que deslocava corpo e balão.
          visibility: position && !modalOpen ? "visible" : "hidden",
          pointerEvents: modalOpen ? "none" : undefined,
          cursor: isDragging ? "grabbing" : "grab",
          touchAction: "none",
          userSelect: "none",
        }}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {showProducts && audience === "public" && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`ella-bubble-pop absolute ${
              placement.vertical === "above" ? "bottom-[calc(100%+10px)]" : "top-[calc(100%+10px)]"
            } ${
              placement.horizontal === "left" ? "right-0" : "left-0"
            } z-30 w-[min(290px,calc(100vw-24px))] rounded-2xl border border-[#22D3EE]/35 bg-[#0B1026]/95 p-3 text-slate-100 shadow-2xl backdrop-blur-xl`}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#22D3EE]">
                <Sparkles className="h-3.5 w-3.5" />
                Mais procurados da loja
              </span>
              <button
                type="button"
                onClick={() => setShowProducts(false)}
                aria-label="Fechar destaques"
                className="!min-h-0 grid h-6 w-6 place-items-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {POPULAR_MASCOT_PRODUCTS.map((item) => (
                <Link
                  key={item.id}
                  to={item.to as "/produtos"}
                  onClick={() => setShowProducts(false)}
                  className="group/card overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] transition hover:border-[#22D3EE]/50 hover:bg-white/[0.08]"
                >
                  <img
                    src={item.image}
                    alt={item.name}
                    loading="lazy"
                    className="h-16 w-full object-cover transition-transform duration-300 group-hover/card:scale-105"
                  />
                  <div className="p-1.5">
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[#22D3EE]">
                      {item.badge}
                    </span>
                    <span className="line-clamp-1 text-[11px] font-semibold text-white">
                      {item.name}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div
          ref={innerRef}
          className="relative will-change-transform"
          style={{ transformOrigin: "center bottom" }}
        >
          {/* Interactive mascot body (tap for reaction / drag to move) */}
          <button
            type="button"
            onClick={handleMascotTap}
            onKeyDown={handleMascotKeyDown}
            aria-label="Interagir com a mascote Ella"
            title="Arraste-me ou toque para falar com a Ella"
            className={`!min-h-0 relative block cursor-grab active:cursor-grabbing rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${audience === "staff" ? "h-[88px] w-[56px] sm:h-[104px] sm:w-[64px]" : "h-[122px] w-[76px] sm:h-[144px] sm:w-[88px]"}`}
          >
            {!mascotImgFailed ? (
              <span className="relative block h-full w-full">
                <img
                  key={displayedPose}
                  src={MASCOT_POSE_SRC[displayedPose]}
                  alt="Mascote Ella Ribeiro"
                  onError={() => setMascotImgFailed(true)}
                  draggable={false}
                  decoding="async"
                  className={`ella-pose-enter ella-pose-${displayedPose} ${
                    expression === "dizzy" ? "ella-mascot-dizzy" : ""
                  } pointer-events-none relative h-full w-full object-contain object-bottom drop-shadow-[0_8px_16px_rgba(2,6,23,0.45)]`}
                />
                {natal ? (
                  <SantaHat className="pointer-events-none absolute -top-5 left-1/2 z-20 w-[92%] -translate-x-[38%] -rotate-6 drop-shadow" />
                ) : null}
              </span>
            ) : (
              <div className="grid h-full w-full place-items-end justify-center pb-2">
                <EllaAvatar
                  src={ELLA_FACE_SRC}
                  size={58}
                  alt="Avatar de Ella — Assistente Virtual"
                  ringClassName="ring-2 ring-[#22D3EE]"
                />
              </div>
            )}
          </button>
        </div>

        {/* Selinho circular no canto INFERIOR, fora do corpo que gira:
            no topo ele cobria cabeça/rosto dela no idle, no arrasto e
            no voo. Embaixo, ao lado dos pés, nunca cobre o rosto. */}
        <Link
          to={destination}
          onClick={suppressClickIfDragged}
          aria-label="Abrir Ella — Atendimento Decode Analytics"
          title={audience === "public" ? "Fale com a Ella" : "Assistente Ella"}
          className={`absolute bottom-0 ${badgeSideClass} z-10 block rounded-full transition-transform hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#22D3EE]/50`}
          draggable={false}
        >
          <div className="relative flex items-center justify-center rounded-full bg-[#7C3AED] p-[2px] shadow-[0_6px_18px_rgba(124,58,237,0.55)]">
            <EllaAvatar
              src={ELLA_FACE_SRC}
              size={38}
              alt="Avatar de Ella — Assistente Virtual"
              ringClassName="ring-2 ring-[#0B1026]"
              className="rounded-full"
              loading="eager"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-[#7C3AED] text-white shadow ring-2 ring-[#0B1026]"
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
    </>
  );
}
