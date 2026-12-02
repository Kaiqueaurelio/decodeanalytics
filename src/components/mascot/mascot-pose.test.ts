import { describe, expect, it } from "vitest";
import { pickPose, RUN_SPEED } from "./mascot-pose";

describe("mascot pose selection", () => {
  it("walks on slow drags and runs on fast drags", () => {
    expect(pickPose("walking", { speed: 300, dx: -10, dy: 5 })).toBe("walking");
    expect(pickPose("dragging", { speed: RUN_SPEED + 1, dx: 10, dy: 0 })).toBe("running");
  });
  it("turns her back only when dragged upward", () => {
    expect(pickPose("dragging", { speed: 300, dx: 0, dy: -40 })).toBe("back");
    expect(pickPose("dragging", { speed: 300, dx: 0, dy: 40 })).toBe("walking");
  });
  it("uses the angry photo only for real errors and crouches while loading", () => {
    expect(pickPose("error", null)).toBe("angry");
    expect(pickPose("thinking", null)).toBe("crouch");
    expect(pickPose("idle", null)).toBe("idle");
  });
  it("is happy on tap and blinks only while idle", () => {
    expect(pickPose("reaction", null)).toBe("happy");
    expect(pickPose("idle", null, { blinking: true })).toBe("blink");
    expect(pickPose("hover", null, { blinking: true })).toBe("smiling");
  });
});
