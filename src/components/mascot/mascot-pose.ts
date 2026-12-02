import type { MascotState } from "./mascot-controller";
import type { MascotPose } from "./mascot-assets";

export type DragMotion = { speed: number; dx: number; dy: number };

/** px/s above which a drag shows the running photo. */
export const RUN_SPEED = 900;

/** Picks one official photo for the current state; no mirroring or invented frames. */
export function pickPose(
  state: MascotState,
  motion: DragMotion | null,
  options: { blinking?: boolean; audience?: "public" | "staff" } = {},
): MascotPose {
  if (state === "walking" || state === "dragging") {
    if (!motion || motion.speed < 40) return "neutral";
    if (motion.speed >= RUN_SPEED) return "running";
    const up = motion.dy < 0 && Math.abs(motion.dy) > Math.abs(motion.dx) * 1.5;
    if (up) return Math.abs(motion.dx) > Math.abs(motion.dy) * 0.4 ? "threeQuarterBack" : "back";
    if (motion.dx > 0 && Math.abs(motion.dx) > Math.abs(motion.dy) * 2) return "profile";
    return "walking";
  }
  switch (state) {
    case "hover":
      return "smiling";
    case "cursor-follow":
      return "threeQuarterFront";
    case "greeting":
    case "reaction":
      return "happy";
    case "success":
      return "jumping";
    case "attention":
      return "surprised";
    case "thinking":
      return "crouch";
    case "error":
      return "angry";
    case "reduced-motion":
      return "front";
    default:
      if (options.blinking) return "blink";
      return options.audience === "staff" ? "front" : "idle";
  }
}
