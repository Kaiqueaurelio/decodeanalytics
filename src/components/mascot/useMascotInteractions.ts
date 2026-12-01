import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { MascotController } from "./mascot-controller";
import type { MascotContext, MascotState } from "./mascot-controller";

const phrases = {
  public: {
    hover: ["Vamos encontrar o que você precisa?", "Oi! Posso ajudar com os serviços?"],
    greeting: ["Olá! Seja bem-vindo.", "Estou por aqui se precisar."],
    attention: ["Precisa de uma mão?", "Pode contar comigo."],
  },
  staff: {
    hover: ["Vamos organizar o próximo passo?", "Olá! Como posso ajudar?"],
    greeting: ["Bom trabalho por aí!", "Pronta para ajudar."],
    attention: ["Estou por aqui.", "Precisando, é só chamar."],
  },
};

export function useMascotInteractions({
  target,
  audience,
  pathname,
  loading,
  context,
  enabled,
}: {
  target: RefObject<HTMLDivElement | null>;
  audience: "public" | "staff";
  pathname: string;
  loading: boolean;
  context?: MascotContext;
  enabled: boolean;
}) {
  const [state, setState] = useState<MascotState>("idle");
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState("");
  const [reduced, setReduced] = useState(false);
  const controllerRef = useRef<MascotController | null>(null);
  if (!controllerRef.current) controllerRef.current = new MascotController(setState);
  const controller = controllerRef.current;
  const phraseIndex = useRef(0);
  const bubbleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const request = useCallback(
    (next: MascotState, duration = 1200) => {
      if (!controller.active) return;
      controller.request(next, duration);
      const key = next === "hover" || next === "greeting" || next === "attention" ? next : null;
      if (key) {
        const options = phrases[audience][key];
        setMessage(options[phraseIndex.current++ % options.length] ?? options[0]);
        clearTimeout(bubbleTimer.current);
        bubbleTimer.current = setTimeout(() => setMessage(""), 2600);
      }
    },
    [audience, controller],
  );

  useEffect(() => {
    if (!enabled) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let intersecting = true;
    let focused = true;
    let blocked = false;
    const sync = () => {
      const nextActive = intersecting && focused && !document.hidden && !blocked;
      setActive(nextActive);
      controller.setActive(nextActive);
      if (!nextActive) {
        clearTimeout(bubbleTimer.current);
        setMessage("");
      }
    };
    const motionChanged = () => {
      setReduced(media.matches);
      controller.setReduced(media.matches);
      sync();
    };
    const onBlur = () => {
      focused = false;
      sync();
    };
    const onFocus = () => {
      focused = true;
      sync();
    };
    const checkDialog = () => {
      const next = Boolean(
        document.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
        ),
      );
      if (next !== blocked) {
        blocked = next;
        sync();
      }
    };
    const intersection = new IntersectionObserver(([entry]) => {
      intersecting = entry?.isIntersecting ?? false;
      sync();
    });
    if (target.current) intersection.observe(target.current);
    const observer = new MutationObserver(checkDialog);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state"],
    });
    checkDialog();
    motionChanged();
    media.addEventListener("change", motionChanged);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      media.removeEventListener("change", motionChanged);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      intersection.disconnect();
      observer.disconnect();
      clearTimeout(bubbleTimer.current);
      controller.dispose();
    };
  }, [controller, target, enabled]);

  useEffect(() => {
    if (!enabled || !active || reduced) return;
    let lastScroll = 0;
    const scroll = () => {
      const now = Date.now();
      if (now - lastScroll > 6000 && controller.state === "idle") {
        lastScroll = now;
        controller.request("reaction", 600);
      }
    };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [active, reduced, controller, enabled]);

  useEffect(() => {
    if (enabled && active)
      request(loading ? "thinking" : (context ?? "greeting"), loading ? 0 : 1400);
  }, [pathname, loading, context, enabled, active, request]);

  // The quiet nudge is visual only; no live region or unsolicited announcement.
  return {
    state,
    active,
    reduced,
    message,
    request,
    drag: controller.drag,
    release: controller.release,
  };
}
