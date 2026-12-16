/**
 * Física pura do mascote arremessável (sem DOM, testável).
 * Unidades: posição em px (canto superior esquerdo), velocidade em px/s,
 * rotação em graus e velocidade angular em graus/s.
 */

export interface PhysicsBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  angularVelocity: number;
}

export interface PhysicsBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface PhysicsStepResult {
  body: PhysicsBody;
  /** Maior velocidade de impacto neste passo (px/s); 0 se não bateu. */
  impactSpeed: number;
  hitFloor: boolean;
  hitWall: boolean;
  hitCeiling: boolean;
  /** Parou no chão, sem energia para continuar quicando/rolando. */
  settled: boolean;
}

export const GRAVITY_PX_S2 = 2400;
const FLOOR_RESTITUTION = 0.55;
const WALL_RESTITUTION = 0.65;
const CEILING_RESTITUTION = 0.5;
const AIR_DRAG_PER_S = 0.12;
const FLOOR_FRICTION_PER_S = 3.2;
const SETTLE_SPEED_PX_S = 70;
const MAX_DT_S = 1 / 30;

/** Impacto acima disso é "batida forte" (frase da coluna de pixels). */
export const HARD_IMPACT_PX_S = 720;

function nearestUpright(rotation: number): number {
  return Math.round(rotation / 360) * 360;
}

export function stepPhysics(
  body: PhysicsBody,
  bounds: PhysicsBounds,
  dtSeconds: number,
): PhysicsStepResult {
  const dt = Math.max(0, Math.min(dtSeconds, MAX_DT_S));
  let { x, y, vx, vy, rotation, angularVelocity } = body;

  vy += GRAVITY_PX_S2 * dt;
  const drag = Math.exp(-AIR_DRAG_PER_S * dt);
  vx *= drag;
  vy *= drag;

  x += vx * dt;
  y += vy * dt;
  rotation += angularVelocity * dt;

  let impactSpeed = 0;
  let hitFloor = false;
  let hitWall = false;
  let hitCeiling = false;

  if (x < bounds.minX) {
    impactSpeed = Math.max(impactSpeed, Math.abs(vx));
    x = bounds.minX;
    vx = Math.abs(vx) * WALL_RESTITUTION;
    angularVelocity *= -0.55;
    hitWall = true;
  } else if (x > bounds.maxX) {
    impactSpeed = Math.max(impactSpeed, Math.abs(vx));
    x = bounds.maxX;
    vx = -Math.abs(vx) * WALL_RESTITUTION;
    angularVelocity *= -0.55;
    hitWall = true;
  }

  if (y < bounds.minY) {
    impactSpeed = Math.max(impactSpeed, Math.abs(vy));
    y = bounds.minY;
    vy = Math.abs(vy) * CEILING_RESTITUTION;
    angularVelocity *= 0.7;
    hitCeiling = true;
  }

  const onFloor = y >= bounds.maxY;
  if (onFloor) {
    if (vy > 0) {
      impactSpeed = Math.max(impactSpeed, vy);
      hitFloor = vy > SETTLE_SPEED_PX_S;
      vy = vy > SETTLE_SPEED_PX_S ? -vy * FLOOR_RESTITUTION : 0;
      angularVelocity *= 0.55;
    }
    y = bounds.maxY;
    // Atrito do chão: rola deslizando e perde energia.
    vx *= Math.exp(-FLOOR_FRICTION_PER_S * dt);
    if (Math.abs(vx) < 12) vx = 0;
  }

  const upright = nearestUpright(rotation);
  const restingOnFloor = y >= bounds.maxY && vy === 0;
  if (restingOnFloor) {
    // Volta a ficar de pé suavemente ao aterrissar.
    rotation += (upright - rotation) * Math.min(1, dt * 10);
    angularVelocity *= Math.exp(-6 * dt);
    if (Math.abs(upright - rotation) < 0.6) rotation = upright;
  }

  const settled = restingOnFloor && vx === 0 && Math.abs(rotation - upright) < 0.6;

  return {
    body: { x, y, vx, vy, rotation, angularVelocity },
    impactSpeed,
    hitFloor,
    hitWall,
    hitCeiling,
    settled,
  };
}

/** Velocidade inicial do giro a partir do arremesso horizontal. */
export function spinFromThrow(vx: number): number {
  const spin = vx * 0.55;
  return Math.max(-720, Math.min(720, spin));
}
