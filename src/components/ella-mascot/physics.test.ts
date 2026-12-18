import { describe, expect, it } from "vitest";
import {
  HARD_IMPACT_PX_S,
  bubbleAnchor,
  clampPatrolLeft,
  patrolPathIsClear,
  patrolSpotIsClear,
  easeInOutCubic,
  easeInOutSine,
  easeOutCubic,
  gaitBob,
  gaitFrame,
  mascotHeadPoint,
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
} from "./physics";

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
    // Com subpassos ela já sobe um pouco dentro do mesmo passo após quicar.
    expect(result.body.y).toBeLessThanOrEqual(BOUNDS.maxY);
    expect(result.body.y).toBeGreaterThan(BOUNDS.maxY - 20);
    expect(result.body.vy).toBeLessThan(0);
    expect(Math.abs(result.body.vy)).toBeLessThan(900);
  });

  it("bounces on the walls reversing horizontal velocity", () => {
    const right = stepPhysics(body({ x: 299, vx: 800 }), BOUNDS, 1 / 60);
    expect(right.hitWall).toBe(true);
    // Com subpassos ela já volta um pouco dentro do mesmo passo após bater.
    expect(right.body.x).toBeLessThanOrEqual(BOUNDS.maxX);
    expect(right.body.x).toBeGreaterThan(BOUNDS.maxX - 20);
    expect(right.body.vx).toBeLessThan(0);

    const left = stepPhysics(body({ x: 1, vx: -800 }), BOUNDS, 1 / 60);
    expect(left.hitWall).toBe(true);
    expect(left.body.x).toBeGreaterThanOrEqual(BOUNDS.minX);
    expect(left.body.x).toBeLessThan(BOUNDS.minX + 20);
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
    expect(spinFromThrow(5000)).toBeLessThanOrEqual(320);
    expect(spinFromThrow(-5000)).toBeGreaterThanOrEqual(-320);
    // Jogada para o alto gira bem menos (pose de pulo/queda legível).
    expect(Math.abs(spinFromThrow(800, -1600))).toBeLessThan(Math.abs(spinFromThrow(800, 0)) * 0.5);
    expect(Math.abs(spinFromThrow(800, 600))).toBe(Math.abs(spinFromThrow(800, 0)));
  });
});

describe("soft cartoon landing and energy loss", () => {
  it("substeps keep a hard throw inside the bounds even with a large dt", () => {
    const wall = stepPhysics(body({ x: 280, y: 100, vx: 2600 }), BOUNDS, 1 / 30);
    expect(wall.hitWall).toBe(true);
    expect(wall.body.x).toBeLessThanOrEqual(BOUNDS.maxX);
    expect(wall.body.x).toBeGreaterThanOrEqual(BOUNDS.minX);
    expect(wall.body.vx).toBeLessThan(0);

    const floor = stepPhysics(body({ x: 100, y: 480, vy: 2600 }), BOUNDS, 1 / 30);
    expect(floor.hitFloor).toBe(true);
    expect(floor.body.y).toBeLessThanOrEqual(BOUNDS.maxY);
    expect(floor.body.y).toBeGreaterThanOrEqual(BOUNDS.minY);
    expect(floor.body.vy).toBeLessThan(0);

    // E continua dentro dos limites passo após passo.
    let current = body({ x: 10, y: 10, vx: 2600, vy: -2600, angularVelocity: 540 });
    for (let i = 0; i < 60 * 4; i += 1) {
      const result = stepPhysics(current, BOUNDS, 1 / 30);
      current = result.body;
      expect(current.x).toBeGreaterThanOrEqual(BOUNDS.minX);
      expect(current.x).toBeLessThanOrEqual(BOUNDS.maxX);
      expect(current.y).toBeGreaterThanOrEqual(BOUNDS.minY);
      expect(current.y).toBeLessThanOrEqual(BOUNDS.maxY);
    }
  });

  it("a weak floor bounce restitutes proportionally less than a strong one", () => {
    // Um único subpasso (1/240) já encostada no chão: razão = restituição.
    const weak = stepPhysics(body({ y: BOUNDS.maxY, vy: 200 }), BOUNDS, 1 / 240);
    const strong = stepPhysics(body({ y: BOUNDS.maxY, vy: 1200 }), BOUNDS, 1 / 240);
    const weakRatio = Math.abs(weak.body.vy) / 200;
    const strongRatio = Math.abs(strong.body.vy) / 1200;
    expect(weak.hitFloor).toBe(true);
    expect(strong.hitFloor).toBe(true);
    expect(weakRatio).toBeLessThan(0.4);
    expect(strongRatio).toBeGreaterThan(0.45);
    expect(weakRatio).toBeLessThan(strongRatio - 0.15);
  });

  it("a hard throw loses energy fast: after the wall |vx| is under half", () => {
    const result = stepPhysics(body({ x: 290, y: 100, vx: 2600 }), BOUNDS, 1 / 30);
    expect(result.hitWall).toBe(true);
    expect(Math.abs(result.body.vx)).toBeLessThan(2600 / 2);

    // E o arrasto do ar continua comendo a velocidade no voo.
    let current = body({ x: 0, y: 0, vx: 2000 });
    const wide = { minX: 0, maxX: 100000, minY: 0, maxY: 100000 };
    for (let i = 0; i < 60; i += 1) {
      current = stepPhysics(current, wide, 1 / 60).body;
    }
    expect(current.vx).toBeLessThan(2000 * 0.8);
    expect(current.vx).toBeGreaterThan(0);
  });

  it("spin is capped lower and angular velocity is damped in the air", () => {
    expect(spinFromThrow(5000)).toBeLessThanOrEqual(320);
    expect(spinFromThrow(-5000)).toBeGreaterThanOrEqual(-320);

    const wide = { minX: 0, maxX: 100000, minY: 0, maxY: 100000 };
    let current = body({ x: 1000, y: 1000, angularVelocity: 540 });
    for (let i = 0; i < 30; i += 1) {
      current = stepPhysics(current, wide, 1 / 60).body;
    }
    expect(current.angularVelocity).toBeGreaterThan(0);
    expect(current.angularVelocity).toBeLessThan(540 * 0.75);
  });

  it("bouncing also damps the spin", () => {
    const wall = stepPhysics(
      body({ x: 299, y: 100, vx: 800, angularVelocity: 500 }),
      BOUNDS,
      1 / 240,
    );
    expect(wall.hitWall).toBe(true);
    expect(Math.abs(wall.body.angularVelocity)).toBeLessThan(500 / 2);
  });

  it("returns upright progressively, without a rotation snap", () => {
    let current = body({ y: BOUNDS.maxY, vy: 0, rotation: 80 });
    const first = stepPhysics(current, BOUNDS, 1 / 60);
    // Num passo ela mal sai do lugar: nada de cair de pé de uma vez.
    expect(Math.abs(first.body.rotation - 80)).toBeLessThan(5);
    expect(first.settled).toBe(false);

    current = first.body;
    let settled = false;
    let previous = current.rotation;
    for (let i = 0; i < 60 * 5 && !settled; i += 1) {
      const result = stepPhysics(current, BOUNDS, 1 / 60);
      current = result.body;
      settled = result.settled;
      // Nenhum passo gira de uma vez (sem snap), mesmo perto do fim.
      expect(Math.abs(current.rotation - previous)).toBeLessThan(10);
      previous = current.rotation;
    }
    expect(settled).toBe(true);
    expect(Math.abs(current.rotation % 360)).toBeLessThan(1);
  });
});

describe("spring", () => {
  it("converges to the target with a subtle overshoot and settles", () => {
    let state: SpringState = { value: 0, velocity: 0 };
    let max = -Infinity;
    for (let i = 0; i < 60 * 3; i += 1) {
      state = stepSpring(state, 1, 1 / 60);
      max = Math.max(max, state.value);
    }
    expect(max).toBeGreaterThan(1);
    expect(max).toBeLessThan(1.15);
    expect(state.value).toBeCloseTo(1, 3);
    expect(springSettled(state, 1)).toBe(true);
    expect(springSettled({ value: 0, velocity: 0 }, 1)).toBe(false);
  });

  it("clamps a huge dt instead of exploding and does not mutate the input", () => {
    const input: SpringState = { value: 0, velocity: 0 };
    const result = stepSpring(input, 1, 10);
    expect(Number.isFinite(result.value)).toBe(true);
    expect(Math.abs(result.value)).toBeLessThan(1.5);
    expect(input).toEqual({ value: 0, velocity: 0 });
  });

  it("respects custom stiffness/damping (critically damped: no overshoot)", () => {
    let state: SpringState = { value: 0, velocity: 0 };
    let max = -Infinity;
    for (let i = 0; i < 60 * 3; i += 1) {
      state = stepSpring(state, 1, 1 / 60, { stiffness: 100, damping: 20 });
      max = Math.max(max, state.value);
    }
    expect(max).toBeLessThanOrEqual(1.001);
    expect(springSettled(state, 1, 0.01)).toBe(true);
  });
});

describe("squash and stretch", () => {
  it("squash is neutral at zero impact and directional per axis", () => {
    expect(squashForImpact(0, "floor")).toEqual({ scaleX: 1, scaleY: 1 });
    expect(squashForImpact(0, "wall")).toEqual({ scaleX: 1, scaleY: 1 });
    expect(squashForImpact(0, "ceiling")).toEqual({ scaleX: 1, scaleY: 1 });

    const floor = squashForImpact(900, "floor");
    expect(floor.scaleY).toBeLessThan(1);
    expect(floor.scaleX).toBeGreaterThan(1);

    const wall = squashForImpact(900, "wall");
    expect(wall.scaleX).toBeLessThan(1);
    expect(wall.scaleY).toBeGreaterThan(1);

    // Teto achata menos que o chão para o mesmo impacto.
    const ceiling = squashForImpact(900, "ceiling");
    expect(ceiling.scaleY).toBeLessThan(1);
    expect(ceiling.scaleY).toBeGreaterThan(floor.scaleY);
  });

  it("squash grows with impact and never leaves [0.86, 1.08]", () => {
    const soft = squashForImpact(200, "floor");
    const hard = squashForImpact(2000, "floor");
    expect(hard.scaleY).toBeLessThan(soft.scaleY);
    expect(hard.scaleX).toBeGreaterThan(soft.scaleX);

    for (const axis of ["floor", "wall", "ceiling"] as const) {
      for (const impact of [0, 100, 720, 2600, 100000]) {
        const { scaleX, scaleY } = squashForImpact(impact, axis);
        expect(scaleX).toBeGreaterThanOrEqual(0.86);
        expect(scaleX).toBeLessThanOrEqual(1.08);
        expect(scaleY).toBeGreaterThanOrEqual(0.86);
        expect(scaleY).toBeLessThanOrEqual(1.08);
      }
    }
  });

  it("stretch elongates Y, thins X and stays within limits", () => {
    expect(stretchForSpeed(0)).toEqual({ scaleX: 1, scaleY: 1 });
    const fast = stretchForSpeed(2000);
    expect(fast.scaleY).toBeGreaterThan(1);
    expect(fast.scaleX).toBeLessThan(1);
    expect(stretchForSpeed(2000).scaleY).toBeGreaterThan(stretchForSpeed(400).scaleY);

    for (const speed of [0, 400, 2600, 100000]) {
      const { scaleX, scaleY } = stretchForSpeed(speed);
      expect(scaleX).toBeGreaterThanOrEqual(0.86);
      expect(scaleX).toBeLessThanOrEqual(1.08);
      expect(scaleY).toBeGreaterThanOrEqual(0.86);
      expect(scaleY).toBeLessThanOrEqual(1.08);
    }
  });
});

describe("easing", () => {
  it("hits the endpoints and the midpoint, clamping outside [0, 1]", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 10);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(-2)).toBe(0);
    expect(easeInOutCubic(3)).toBe(1);

    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it("is monotonic", () => {
    let prevInOut = -Infinity;
    let prevOut = -Infinity;
    for (let i = 0; i <= 100; i += 1) {
      const t = i / 100;
      expect(easeInOutCubic(t)).toBeGreaterThanOrEqual(prevInOut);
      expect(easeOutCubic(t)).toBeGreaterThanOrEqual(prevOut);
      prevInOut = easeInOutCubic(t);
      prevOut = easeOutCubic(t);
    }
  });
});

describe("shadow", () => {
  it("is full at the ground and shrinks/fades monotonically with height", () => {
    const ground = shadowForHeight(0);
    expect(ground.scale).toBeCloseTo(1, 5);
    expect(ground.opacity).toBeCloseTo(0.5, 5);

    let prev = ground;
    for (const height of [50, 150, 300, 600, 1200]) {
      const shadow = shadowForHeight(height);
      expect(shadow.scale).toBeLessThanOrEqual(prev.scale);
      expect(shadow.opacity).toBeLessThanOrEqual(prev.opacity);
      prev = shadow;
    }
  });

  it("respects the floors and darkens a bit when falling fast", () => {
    const high = shadowForHeight(100000);
    expect(high.scale).toBeGreaterThanOrEqual(0.35);
    expect(high.opacity).toBeGreaterThanOrEqual(0.08);

    expect(shadowForHeight(200, 1500).opacity).toBeGreaterThan(shadowForHeight(200, 0).opacity);
    expect(shadowForHeight(200, 1500).scale).toBeCloseTo(shadowForHeight(200, 0).scale, 10);
  });
});

describe("throw velocity from samples", () => {
  it("weights recent samples more than old ones", () => {
    // 200px/s no primeiro trecho, 400px/s no segundo: média simples = 300.
    const { vx, vy } = throwVelocityFromSamples([
      { x: 0, y: 0, t: 0 },
      { x: 10, y: 0, t: 50 },
      { x: 30, y: 0, t: 100 },
    ]);
    expect(vx).toBeGreaterThan(300);
    expect(vx).toBeLessThan(400);
    expect(vy).toBe(0);
  });

  it("ignores samples outside the ~140ms window", () => {
    const { vx } = throwVelocityFromSamples([
      { x: -1000, y: 0, t: 0 },
      { x: 0, y: 0, t: 500 },
      { x: 10, y: 0, t: 550 },
    ]);
    expect(vx).toBeCloseTo(200, 5);
  });

  it("caps the magnitude at 2600px/s keeping the direction", () => {
    const { vx, vy } = throwVelocityFromSamples([
      { x: 0, y: 0, t: 0 },
      { x: 300, y: 400, t: 50 },
    ]);
    expect(Math.hypot(vx, vy)).toBeCloseTo(2600, 5);
    expect(vy / vx).toBeCloseTo(400 / 300, 5);
  });

  it("handles insufficient, duplicated and zero-dt samples", () => {
    expect(throwVelocityFromSamples([])).toEqual({ vx: 0, vy: 0 });
    expect(throwVelocityFromSamples([{ x: 0, y: 0, t: 0 }])).toEqual({ vx: 0, vy: 0 });
    expect(
      throwVelocityFromSamples([
        { x: 0, y: 0, t: 100 },
        { x: 50, y: 50, t: 100 },
      ]),
    ).toEqual({ vx: 0, vy: 0 });

    const withDuplicate = throwVelocityFromSamples([
      { x: 0, y: 0, t: 0 },
      { x: 10, y: 0, t: 50 },
      { x: 10, y: 0, t: 50 },
      { x: 20, y: 0, t: 100 },
    ]);
    expect(withDuplicate.vx).toBeCloseTo(200, 5);
    expect(Number.isFinite(withDuplicate.vx)).toBe(true);
  });
});

describe("bubble anchor follows the mascot body", () => {
  const viewport = { width: 400, height: 800 };
  const bubble = { width: 180, height: 56 };
  const mascot = { width: 76, height: 144 };

  it("tracks the body continuously during flight and landing (no frozen offset)", () => {
    const placement = { vertical: "above", horizontal: "right" } as const;
    const flying = bubbleAnchor({ ...mascot, x: 40, y: 300 }, bubble, viewport, placement);
    const landed = bubbleAnchor({ ...mascot, x: 40, y: 644 }, bubble, viewport, flying.placement);
    // Balão sempre 18px acima do TOPO da cabeça (8% da altura): base +
    // rabinho (6px) nunca descem sobre cabelo/rosto dela.
    expect(flying.y).toBeCloseTo(300 + 144 * 0.08 - 56 - 18, 6);
    expect(landed.y).toBeCloseTo(644 + 144 * 0.08 - 56 - 18, 6);
    expect(flying.y + 56 + 6).toBeLessThan(300 + 144 * 0.08);
    expect(landed.y - flying.y).toBe(644 - 300);
  });

  it("flips below whenever above would not fit whole (never clamped over her face)", () => {
    const above = { vertical: "above", horizontal: "right" } as const;
    // Cabendo inteiro acima da cabeça: fica acima.
    const nearTop = bubbleAnchor({ ...mascot, x: 40, y: 90 }, bubble, viewport, above);
    expect(nearTop.placement.vertical).toBe("above");
    expect(nearTop.y + bubble.height + 6).toBeLessThan(90 + 144 * 0.08);
    // Perto do topo sem caber: vai para baixo dos pés em vez de o clamp
    // empurrar o balão sobre a cabeça/rosto dela.
    const tight = bubbleAnchor({ ...mascot, x: 40, y: 60 }, bubble, viewport, above);
    expect(tight.placement.vertical).toBe("below");
    expect(tight.y).toBe(60 + 144 + 18);
    const atTop = bubbleAnchor({ ...mascot, x: 40, y: 12 }, bubble, viewport, above);
    expect(atTop.placement.vertical).toBe("below");
    expect(atTop.y).toBe(12 + 144 + 18);
    // E volta para cima ao aterrissar no chão.
    const landed = bubbleAnchor({ ...mascot, x: 40, y: 644 }, bubble, viewport, atTop.placement);
    expect(landed.placement.vertical).toBe("above");
  });

  it("never overlaps an avoid rect (catalog bar / CTA), flipping side instead", () => {
    const placement = { vertical: "above", horizontal: "right" } as const;
    // Barra de catálogo logo acima da cabeça: balão acima cobriria a barra.
    const catalogBar = [{ left: 0, top: 300, right: 400, bottom: 356 }];
    const anchor = bubbleAnchor({ ...mascot, x: 40, y: 400 }, bubble, viewport, placement, {
      avoid: catalogBar,
    });
    const overlaps =
      anchor.x < 400 &&
      anchor.x + bubble.width > 0 &&
      anchor.y < 356 &&
      anchor.y + bubble.height > 300;
    expect(overlaps).toBe(false);
    expect(anchor.placement.vertical).toBe("below");
  });

  it("flips horizontally at the right edge and clamps inside the viewport", () => {
    const right = { vertical: "above", horizontal: "right" } as const;
    const anchor = bubbleAnchor({ ...mascot, x: 312, y: 400 }, bubble, viewport, right);
    expect(anchor.placement.horizontal).toBe("left");
    // Rabinho (28px da borda) ancorado no centro da cabeça dela.
    expect(anchor.x).toBe(312 + 76 / 2 - (180 - 28));
    expect(anchor.x + bubble.width).toBeLessThanOrEqual(viewport.width - 8);
  });
});

describe("bubble stays glued through drag -> throw -> impact", () => {
  const viewport = { width: 400, height: 800 };
  const bubble = { width: 250, height: 56 };
  const mascot = { width: 88, height: 144 };
  const placement = { vertical: "above", horizontal: "left" } as const;

  it("tail stays exactly on her head center at every flight position, even at edges", () => {
    // Arrasto no centro -> soltura -> voo até a borda esquerda/topo ->
    // impacto -> aterrissagem no canto: sem flip, sem clamp, sem separar.
    const positions = [
      { x: 160, y: 320 },
      { x: 90, y: 200 },
      { x: 12, y: 60 },
      { x: 12, y: 12 },
      { x: 60, y: 420 },
      { x: 300, y: 644 },
    ];
    for (const pos of positions) {
      const anchor = bubbleAnchor({ ...mascot, ...pos }, bubble, viewport, placement, {
        glued: true,
      });
      expect(anchor.placement).toEqual(placement);
      // Rabinho a 28px da borda direita do balão = centro da cabeça.
      expect(anchor.x + bubble.width - 28).toBe(pos.x + mascot.width / 2);
      expect(anchor.y).toBeCloseTo(pos.y + mascot.height * 0.08 - bubble.height - 18, 6);
    }
  });

  it("auto-hide is deferred while throwing so the bubble survives until landing", () => {
    expect(shouldDeferBubbleHide(true)).toBe(true);
    expect(shouldDeferBubbleHide(false)).toBe(false);
  });
});

describe("patrol pause keeps the whole body visible", () => {
  it("clamps off-screen pause spots to 100% visible by default", () => {
    expect(clampPatrolLeft(-30.4, 76, 400)).toBe(0);
    expect(clampPatrolLeft(400 - 45.6, 76, 400)).toBe(400 - 76);
    expect(clampPatrolLeft(16, 76, 400)).toBe(16);
    expect(clampPatrolLeft(400 - 76 - 16, 76, 400)).toBe(400 - 76 - 16);
  });

  it("rejects pause spots overlapping avoided CTAs", () => {
    const mascot = { width: 88, height: 144 };
    const whatsapp = [{ left: 320, top: 640, right: 376, bottom: 696 }];
    expect(patrolSpotIsClear({ left: 300, top: 620 }, mascot, whatsapp)).toBe(false);
    expect(patrolSpotIsClear({ left: 12, top: 620 }, mascot, whatsapp)).toBe(true);
    expect(patrolSpotIsClear({ left: 300, top: 12 }, mascot, whatsapp)).toBe(true);
  });

  it("rejects pause spots and paths over the fixed store header (Buscar/carrinho/menu)", () => {
    const mascot = { width: 76, height: 122 };
    // Header mobile da loja: logo + carrinho/menu + busca, ~140px.
    const header = [{ left: 0, top: 0, right: 414, bottom: 140 }];
    // Canto superior direito antigo da patrulha: sobre Buscar/menu.
    expect(patrolSpotIsClear({ left: 316, top: 22 }, mascot, header)).toBe(false);
    expect(patrolSpotIsClear({ left: 22, top: 22 }, mascot, header)).toBe(false);
    // Logo abaixo do header: livre.
    expect(patrolSpotIsClear({ left: 316, top: 162 }, mascot, header)).toBe(true);
    // Trajeto que sobe atravessando o header: rejeitado.
    expect(
      patrolPathIsClear({ left: 316, top: 400 }, { left: 316, top: 22 }, mascot, header),
    ).toBe(false);
    expect(
      patrolPathIsClear({ left: 22, top: 400 }, { left: 316, top: 162 }, mascot, header),
    ).toBe(true);
  });

  it("rejects patrol paths that cross avoided CTAs even with clear endpoints", () => {
    const mascot = { width: 76, height: 122 };
    const bottomNav = [{ left: 0, top: 736, right: 400, bottom: 800 }];
    const whatsapp = [{ left: 332, top: 640, right: 388, bottom: 696 }];
    // De cima para o canto inferior: atravessa a navegação inferior.
    expect(
      patrolPathIsClear({ left: 12, top: 12 }, { left: 12, top: 666 }, mascot, bottomNav),
    ).toBe(false);
    // Pela lateral esquerda, parando acima da navegação: livre.
    expect(
      patrolPathIsClear({ left: 12, top: 12 }, { left: 12, top: 500 }, mascot, bottomNav),
    ).toBe(true);
    // Diagonal que passa sobre o WhatsApp: rejeitada.
    expect(
      patrolPathIsClear({ left: 12, top: 540 }, { left: 312, top: 540 }, mascot, whatsapp),
    ).toBe(false);
  });
});

describe("bubble tail follows the ROTATED head during flight", () => {
  const viewport = { width: 1280, height: 800 };
  const bubble = { width: 250, height: 56 };
  const mascot = { width: 88, height: 144 };
  const placement = { vertical: "above", horizontal: "right" } as const;

  it("head point rotates around the base (center bottom)", () => {
    const base = { ...mascot, x: 400, y: 300 };
    const upright = mascotHeadPoint(base);
    expect(upright.x).toBeCloseTo(400 + 44, 6);
    expect(upright.y).toBeCloseTo(300 + 144 * 0.08, 6);
    // 90°: cabeça deitada para a direita da base, na altura da base.
    const sideways = mascotHeadPoint({ ...base, rotationDeg: 90 });
    expect(sideways.x).toBeCloseTo(400 + 44 + (144 - 144 * 0.08), 6);
    expect(sideways.y).toBeCloseTo(300 + 144, 6);
    // 180°: cabeça embaixo da base — longe do topo do container.
    const upsideDown = mascotHeadPoint({ ...base, rotationDeg: 180 });
    expect(upsideDown.x).toBeCloseTo(400 + 44, 6);
    expect(upsideDown.y).toBeCloseTo(300 + 144 + (144 - 144 * 0.08), 6);
  });

  it("glued tail stays on the rotated head at every flight angle (reproduction)", () => {
    // Reprodução do defeito: ancorar no topo do container separava o
    // balão da cabeça girada por até ~127px. Agora o rabinho encosta na
    // cabeça em qualquer ângulo do voo/quique/aterrissagem.
    for (const rotationDeg of [0, 45, 90, 135, 180, 225, 270, 315, 360, -90]) {
      const body = { ...mascot, x: 500, y: 280, rotationDeg, squashX: 1.05, squashY: 0.94 };
      const head = mascotHeadPoint(body);
      const anchor = bubbleAnchor(body, bubble, viewport, placement, { glued: true });
      // Rabinho a 28px da borda esquerda, base do balão 18px acima do
      // topo da cabeça girada: encosta sem cobrir.
      expect(anchor.x + 28).toBeCloseTo(head.x, 6);
      expect(anchor.y + bubble.height + 18).toBeCloseTo(head.y, 6);
    }
  });
});

describe("gait synced to travelled distance (no skating, no fixed 240ms swap)", () => {
  it("frame flips per half-stride of distance, not per time", () => {
    expect(gaitFrame(0, 46)).toBe(0);
    expect(gaitFrame(22, 46)).toBe(0);
    expect(gaitFrame(24, 46)).toBe(1);
    expect(gaitFrame(46, 46)).toBe(0);
    expect(gaitFrame(70, 46)).toBe(1);
  });

  it("bob is continuous, peaks mid-step and returns to ground on foot swap", () => {
    expect(gaitBob(0, 46, 3.4)).toBeCloseTo(0, 6);
    expect(gaitBob(11.5, 46, 3.4)).toBeCloseTo(3.4, 6);
    expect(gaitBob(23, 46, 3.4)).toBeCloseTo(0, 6);
    // Sem degrau: amostras vizinhas diferem pouco.
    for (let d = 0; d < 200; d += 2) {
      expect(Math.abs(gaitBob(d + 2, 46, 3.4) - gaitBob(d, 46, 3.4))).toBeLessThan(1);
    }
  });

  it("easeInOutSine is gentler than cubic at the ends and monotonic", () => {
    expect(easeInOutSine(0)).toBe(0);
    expect(easeInOutSine(0.5)).toBeCloseTo(0.5, 6);
    expect(easeInOutSine(1)).toBe(1);
    let prev = 0;
    for (let t = 0.05; t <= 1; t += 0.05) {
      const v = easeInOutSine(t);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
  });
});
