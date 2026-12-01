export type MascotState =
  | "idle"
  | "blink"
  | "greeting"
  | "wave"
  | "hover"
  | "cursor-follow"
  | "walking"
  | "dragging"
  | "reaction"
  | "success"
  | "error"
  | "thinking"
  | "attention"
  | "reduced-motion";
export type MascotContext = "success" | "error" | "thinking";
export type Position = { left: number; top: number };
export type Viewport = {
  width: number;
  height: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export function clampMascot(
  position: Position,
  size: { width: number; height: number },
  viewport: Viewport,
): Position {
  return {
    left: Math.max(
      viewport.left,
      Math.min(position.left, viewport.width - size.width - viewport.right),
    ),
    top: Math.max(
      viewport.top,
      Math.min(position.top, viewport.height - size.height - viewport.bottom),
    ),
  };
}

/** Whole-sprite renderer capabilities; blink/wave frames can be supplied later. */
export const STATIC_SPRITE_CAPABILITIES = { blink: false, articulatedWave: false } as const;

export class MascotController {
  state: MascotState = "idle";
  reduced = false;
  active = true;
  private dragging = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private nudgeTimer: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly notify: (state: MascotState) => void) {}

  private clearReaction() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
  private commit(state: MascotState) {
    this.state = state;
    this.notify(state);
  }
  request = (state: MascotState, duration = 1200) => {
    if (!this.active || this.dragging || state === "blink") return;
    this.clearReaction();
    this.commit(this.reduced ? "reduced-motion" : state === "wave" ? "greeting" : state);
    if (duration > 0)
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.commit(this.reduced ? "reduced-motion" : "idle");
      }, duration);
  };
  setReduced = (reduced: boolean) => {
    this.reduced = reduced;
    this.clearReaction();
    this.commit(reduced ? "reduced-motion" : "idle");
  };
  setActive = (active: boolean) => {
    this.active = active;
    this.clearReaction();
    clearTimeout(this.nudgeTimer);
    this.nudgeTimer = undefined;
    this.dragging = false;
    this.commit(this.reduced ? "reduced-motion" : "idle");
    // One quiet nudge per visible session, never an endless notification loop.
    if (active && !this.reduced)
      this.nudgeTimer = setTimeout(
        () => {
          this.nudgeTimer = undefined;
          if (this.state === "idle") this.request("attention", 2200);
        },
        45000 + Math.random() * 30000,
      );
  };
  drag = () => {
    if (!this.active) return;
    this.dragging = true;
    this.clearReaction();
    this.commit(this.reduced ? "reduced-motion" : "walking");
    if (!this.reduced)
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.commit("dragging");
      }, 140);
  };
  release = () => {
    this.dragging = false;
    this.request("reaction", 650);
  };
  dispose = () => {
    this.active = false;
    this.clearReaction();
    clearTimeout(this.nudgeTimer);
    this.nudgeTimer = undefined;
  };
}
