import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampMascot, MascotController, STATIC_SPRITE_CAPABILITIES } from "./mascot-controller";

describe("whole-sprite mascot controller", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("returns to idle after a short contextual reaction", () => {
    const controller = new MascotController(vi.fn());
    for (const state of [
      "hover",
      "greeting",
      "reaction",
      "success",
      "error",
      "thinking",
      "attention",
      "cursor-follow",
    ] as const) {
      controller.request(state, 900);
      expect(controller.state).toBe(state);
      vi.advanceTimersByTime(900);
      expect(controller.state).toBe("idle");
    }
    controller.dispose();
  });
  it("prevents hover and context from overriding drag, then settles on release", () => {
    const controller = new MascotController(vi.fn());
    controller.drag();
    expect(controller.state).toBe("walking");
    controller.request("hover");
    expect(controller.state).toBe("walking");
    vi.advanceTimersByTime(140);
    expect(controller.state).toBe("dragging");
    controller.release();
    expect(controller.state).toBe("reaction");
    vi.advanceTimersByTime(650);
    expect(controller.state).toBe("idle");
    controller.dispose();
  });
  it("does not invent a blink or articulated wave for the frontal asset", () => {
    const controller = new MascotController(vi.fn());
    controller.request("blink");
    expect(controller.state).toBe("idle");
    expect(STATIC_SPRITE_CAPABILITIES).toEqual({ blink: false, articulatedWave: false });
    controller.request("wave");
    expect(controller.state).toBe("greeting");
    controller.dispose();
  });
  it("honors reduced motion for hover, drag and idle nudges", () => {
    const controller = new MascotController(vi.fn());
    controller.setReduced(true);
    controller.setActive(true);
    controller.request("hover");
    controller.drag();
    expect(controller.state).toBe("reduced-motion");
    controller.release();
    vi.advanceTimersByTime(90000);
    expect(controller.state).toBe("reduced-motion");
    expect(vi.getTimerCount()).toBe(0);
    controller.dispose();
  });
  it("cancels timers while suspended and ignores background interactions", () => {
    const notify = vi.fn();
    const controller = new MascotController(notify);
    controller.setActive(true);
    controller.request("success");
    expect(vi.getTimerCount()).toBe(2);
    controller.setActive(false);
    expect(vi.getTimerCount()).toBe(0);
    controller.request("error");
    expect(controller.state).toBe("idle");
    controller.dispose();
    notify.mockClear();
    vi.runAllTimers();
    expect(notify).not.toHaveBeenCalled();
  });
  it("cleans up a pending step and nudge on disposal", () => {
    const controller = new MascotController(vi.fn());
    controller.setActive(true);
    controller.drag();
    expect(vi.getTimerCount()).toBe(2);
    controller.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("keeps the sprite above the mobile menu and inside viewport on resize", () => {
    expect(
      clampMascot(
        { left: 500, top: 900 },
        { width: 72, height: 178 },
        { width: 390, height: 844, top: 204, bottom: 104, left: 16, right: 16 },
      ),
    ).toEqual({ left: 302, top: 562 });
    expect(
      clampMascot(
        { left: -100, top: -100 },
        { width: 72, height: 178 },
        { width: 320, height: 568, top: 204, bottom: 104, left: 16, right: 16 },
      ),
    ).toEqual({ left: 16, top: 204 });
  });
});
