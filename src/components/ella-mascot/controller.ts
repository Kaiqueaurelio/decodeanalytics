import type { MascotPose } from "./tips";

export type MascotState =
  | "idle"
  | "walking"
  | "running"
  | "thinking"
  | "greeting"
  | "success"
  | "reaction"
  | "error";

export interface MascotSignals {
  hasError?: boolean;
  isThinking?: boolean;
  isDragging?: boolean;
  dragSpeedPxPerMs?: number;
  activeReaction?: "greeting" | "success" | "reaction" | null;
}

const FAST_DRAG_THRESHOLD_PX_MS = 0.75;

/**
 * Central state-machine resolver for Ella Mascot.
 * Priority: error > dragging (run/walk) > reaction/greeting/success > thinking > idle.
 */
export function resolveMascotState(signals: MascotSignals): MascotState {
  if (signals.hasError) return "error";

  if (signals.isDragging) {
    const speed = signals.dragSpeedPxPerMs ?? 0;
    return speed >= FAST_DRAG_THRESHOLD_PX_MS ? "running" : "walking";
  }

  if (signals.activeReaction) return signals.activeReaction;
  if (signals.isThinking) return "thinking";
  return "idle";
}

/**
 * Maps a high-level MascotState to the corresponding visual asset key.
 */
export function stateToPoseAsset(state: MascotState): MascotPose {
  switch (state) {
    case "walking":
      return "walk";
    case "running":
      return "run";
    case "thinking":
      return "think";
    case "greeting":
      return "wave";
    case "success":
      return "celebrate";
    case "reaction":
      return "present";
    case "error":
      return "crouch";
    case "idle":
    default:
      return "idle";
  }
}
