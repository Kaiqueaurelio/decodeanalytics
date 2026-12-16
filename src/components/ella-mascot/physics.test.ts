import { describe, expect, it } from "vitest";
import { HARD_IMPACT_PX_S, spinFromThrow, stepPhysics, type PhysicsBody } from "./physics";

const BOUNDS = { minX: 0, maxX: 300, minY: 0, maxY: 500 };

function body(partial: Partial<PhysicsBody>): PhysicsBody {
  return { x: 100, y: 100, vx: 0, vy: 0, rotation: 0, angularVelocity: 0, ...partial };
}

describe("mascot throw physics", () => {
  it("gravity accelerates the fall", () => {
    const first = stepPhysics(body({}), BOUNDS, 1 / 60);
    const second = stepPhysics(first.body, BOUNDS, 1 / 60);
    expect(first.body.vy).toBeGreaterThan(0);
    expect(second.body.vy).toBeGreaterThan(first.body.vy);
    expect(second.body.y).toBeGreaterThan(first.body.y);
  });

  it("bounces on the floor losing energy and reports the impact", () => {
    const result = stepPhysics(body({ y: 499, vy: 900 }), BOUNDS, 1 / 60);
    expect(result.hitFloor).toBe(true);
    expect(result.impactSpeed).toBeGreaterThan(HARD_IMPACT_PX_S);
    expect(result.body.y).toBe(BOUNDS.maxY);
    expect(result.body.vy).toBeLessThan(0);
    expect(Math.abs(result.body.vy)).toBeLessThan(900);
  });

  it("bounces on the walls reversing horizontal velocity", () => {
    const right = stepPhysics(body({ x: 299, vx: 800 }), BOUNDS, 1 / 60);
    expect(right.hitWall).toBe(true);
    expect(right.body.x).toBe(BOUNDS.maxX);
    expect(right.body.vx).toBeLessThan(0);

    const left = stepPhysics(body({ x: 1, vx: -800 }), BOUNDS, 1 / 60);
    expect(left.hitWall).toBe(true);
    expect(left.body.x).toBe(BOUNDS.minX);
    expect(left.body.vx).toBeGreaterThan(0);
  });

  it("eventually settles upright on the floor", () => {
    let current = body({ x: 40, y: 120, vx: 900, vy: -700, angularVelocity: 500 });
    let settled = false;
    for (let i = 0; i < 60 * 12 && !settled; i += 1) {
      const result = stepPhysics(current, BOUNDS, 1 / 60);
      current = result.body;
      settled = result.settled;
    }
    expect(settled).toBe(true);
    expect(current.y).toBe(BOUNDS.maxY);
    expect(current.vx).toBe(0);
    expect(current.vy).toBe(0);
    expect(Math.abs(current.rotation % 360)).toBeLessThan(1);
  });

  it("spin follows throw direction and is capped", () => {
    expect(spinFromThrow(600)).toBeGreaterThan(0);
    expect(spinFromThrow(-600)).toBeLessThan(0);
    expect(spinFromThrow(5000)).toBeLessThanOrEqual(720);
    expect(spinFromThrow(-5000)).toBeGreaterThanOrEqual(-720);
  });
});
