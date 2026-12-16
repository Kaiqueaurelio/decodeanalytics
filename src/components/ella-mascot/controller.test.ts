import { describe, expect, it } from "vitest";
import { resolveMascotState, stateToPoseAsset } from "./controller";

describe("MascotController state resolution", () => {
  it("prioritizes error over all other states", () => {
    expect(
      resolveMascotState({
        hasError: true,
        isDragging: true,
        dragSpeedPxPerMs: 1.5,
        activeReaction: "greeting",
        isThinking: true,
      }),
    ).toBe("error");
  });

  it("selects walking for slow drag and running for fast drag", () => {
    expect(resolveMascotState({ isDragging: true, dragSpeedPxPerMs: 0.25 })).toBe("walking");
    expect(resolveMascotState({ isDragging: true, dragSpeedPxPerMs: 1.1 })).toBe("running");
  });

  it("selects thinking when waiting and idle by default", () => {
    expect(resolveMascotState({ isThinking: true })).toBe("thinking");
    expect(resolveMascotState({})).toBe("idle");
  });

  it("maps every MascotState to a valid pose asset", () => {
    expect(stateToPoseAsset("idle")).toBe("idle");
    expect(stateToPoseAsset("walking")).toBe("walk");
    expect(stateToPoseAsset("running")).toBe("run");
    expect(stateToPoseAsset("thinking")).toBe("think");
    expect(stateToPoseAsset("greeting")).toBe("wave");
    expect(stateToPoseAsset("success")).toBe("celebrate");
    expect(stateToPoseAsset("reaction")).toBe("present");
  });
});
