/**
 * Física pura do mascote arremessável (sem DOM, testável).
 * Unidades: posição em px (canto superior esquerdo), velocidade em px/s,
 * rotação em graus e velocidade angular em graus/s.
 *
 * A sensação buscada é a de desenho animado macio: quiques que perdem
 * energia rápido, aterrissagem amortecida, giro que desacelera no ar e
 * volta a ficar de pé progressivamente (mola), sem snap de rotação.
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

/** Restituição da parede: bate e volta com menos da metade da energia. */
const WALL_RESTITUTION = 0.45;
const CEILING_RESTITUTION = 0.42;
/**
 * Restituição do chão dependente do impacto: impacto fraco/moderado quica
 * bem menos (aterrissagem macia) e só impacto forte chega ao teto.
 */
const FLOOR_RESTITUTION_MIN = 0.28;
const FLOOR_RESTITUTION_MAX = 0.55;
const FLOOR_RESTITUTION_FULL_IMPACT_PX_S = 900;

const AIR_DRAG_PER_S = 0.3;
/** Amortecimento angular no ar: o giro perde força sozinho ao voar. */
const AIR_ANGULAR_DAMPING_PER_S = 0.85;
const FLOOR_FRICTION_PER_S = 3.2;
const SETTLE_SPEED_PX_S = 70;
const MAX_DT_S = 1 / 30;
/** Subpasso máximo: mesmo a 2600px/s anda ~11px por subpasso, sem atravessar. */
const MAX_SUBSTEP_S = 1 / 240;

/** Mola que volta a ficar de pé: quase criticamente amortecida, sem snap. */
const UPRIGHT_STIFFNESS = 34;
const UPRIGHT_DAMPING = 10.5;
const UPRIGHT_MAX_ANGULAR_VELOCITY = 260;

/** Impacto acima disso é "batida forte" (frase da coluna de pixels). */
export const HARD_IMPACT_PX_S = 720;

/** Teto de magnitude da velocidade de arremesso (px/s). */
const MAX_THROW_SPEED_PX_S = 2600;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function nearestUpright(rotation: number): number {
  return Math.round(rotation / 360) * 360;
}

/**
 * Restituição do chão para uma velocidade de impacto: ~0.28 em impacto
 * fraco (até ~300px/s fica perto disso) subindo suavemente até 0.55 em
 * impacto forte (>= 900px/s). Curva smoothstep, sem degrau.
 */
function floorRestitution(impactSpeed: number): number {
  const t = clamp((impactSpeed - 150) / (FLOOR_RESTITUTION_FULL_IMPACT_PX_S - 150), 0, 1);
  const smooth = t * t * (3 - 2 * t);
  return FLOOR_RESTITUTION_MIN + (FLOOR_RESTITUTION_MAX - FLOOR_RESTITUTION_MIN) * smooth;
}

export function stepPhysics(
  body: PhysicsBody,
  bounds: PhysicsBounds,
  dtSeconds: number,
): PhysicsStepResult {
  const dt = clamp(finiteOr(dtSeconds, 0), 0, MAX_DT_S);
  const substeps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP_S));
  const subDt = dt / substeps;

  let { x, y, vx, vy, rotation, angularVelocity } = body;

  let impactSpeed = 0;
  let hitFloor = false;
  let hitWall = false;
  let hitCeiling = false;

  for (let step = 0; step < substeps; step += 1) {
    const restingOnFloor = y >= bounds.maxY && vy === 0;

    vy += GRAVITY_PX_S2 * subDt;
    const drag = Math.exp(-AIR_DRAG_PER_S * subDt);
    vx *= drag;
    vy *= drag;

    if (restingOnFloor) {
      // Volta a ficar de pé como uma mola amortecida: acelera aos poucos,
      // desacelera ao chegar e assenta sem pulo de rotação.
      const diff = nearestUpright(rotation) - rotation;
      const angularAccel = UPRIGHT_STIFFNESS * diff - UPRIGHT_DAMPING * angularVelocity;
      angularVelocity = clamp(
        angularVelocity + angularAccel * subDt,
        -UPRIGHT_MAX_ANGULAR_VELOCITY,
        UPRIGHT_MAX_ANGULAR_VELOCITY,
      );
    } else {
      angularVelocity *= Math.exp(-AIR_ANGULAR_DAMPING_PER_S * subDt);
    }

    x += vx * subDt;
    y += vy * subDt;
    rotation += angularVelocity * subDt;

    if (x < bounds.minX) {
      impactSpeed = Math.max(impactSpeed, Math.abs(vx));
      x = bounds.minX;
      vx = Math.abs(vx) * WALL_RESTITUTION;
      angularVelocity *= -0.35;
      hitWall = true;
    } else if (x > bounds.maxX) {
      impactSpeed = Math.max(impactSpeed, Math.abs(vx));
      x = bounds.maxX;
      vx = -Math.abs(vx) * WALL_RESTITUTION;
      angularVelocity *= -0.35;
      hitWall = true;
    }

    if (y < bounds.minY) {
      impactSpeed = Math.max(impactSpeed, Math.abs(vy));
      y = bounds.minY;
      vy = Math.abs(vy) * CEILING_RESTITUTION;
      angularVelocity *= 0.5;
      hitCeiling = true;
    }

    if (y >= bounds.maxY) {
      if (vy > SETTLE_SPEED_PX_S) {
        // Aterrissagem de verdade (não o contato de repouso de cada subpasso).
        impactSpeed = Math.max(impactSpeed, vy);
        hitFloor = true;
        vy = -vy * floorRestitution(vy);
        angularVelocity *= 0.4;
      } else if (vy > 0) {
        vy = 0;
      }
      y = bounds.maxY;
      // Atrito do chão: rola deslizando e perde energia.
      vx *= Math.exp(-FLOOR_FRICTION_PER_S * subDt);
      if (Math.abs(vx) < 12) vx = 0;
    }
  }

  const upright = nearestUpright(rotation);
  const restingOnFloor = y >= bounds.maxY && vy === 0;
  const settled =
    restingOnFloor &&
    vx === 0 &&
    Math.abs(rotation - upright) < 0.6 &&
    Math.abs(angularVelocity) < 8;

  return {
    body: { x, y, vx, vy, rotation, angularVelocity },
    impactSpeed,
    hitFloor,
    hitWall,
    hitCeiling,
    settled,
  };
}

/**
 * Velocidade inicial do giro a partir do arremesso (teto 320°/s).
 * Jogada para o ALTO ela gira bem menos: a pose de pulo/queda precisa
 * ficar legível na subida e na descida, não virar um pião de cabeça
 * para baixo. Quanto mais forte a subida, menor o giro (piso 35%).
 */
export function spinFromThrow(vx: number, vy = 0): number {
  const upSpeed = Math.max(0, -finiteOr(vy, 0));
  const upFactor = clamp(1 - Math.max(0, upSpeed - 400) / 1600, 0.35, 1);
  const spin = finiteOr(vx, 0) * 0.45 * upFactor;
  return clamp(spin, -320, 320);
}

/* ------------------------------------------------------------------ */
/* Mola pura (squash, tilt, balão)                                     */
/* ------------------------------------------------------------------ */

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringOptions {
  stiffness?: number;
  damping?: number;
}

/**
 * Padrão levemente subamortecido (zeta ~0.63): passa um pouquinho do alvo
 * e volta, com overshoot elástico sutil, sem oscilar para sempre.
 */
const SPRING_DEFAULT_STIFFNESS = 160;
const SPRING_DEFAULT_DAMPING = 16;
const SPRING_MAX_DT_S = 1 / 20;
const SPRING_MAX_SUBSTEP_S = 1 / 480;

/**
 * Integra uma mola amortecida em direção a `target` com Euler semi-implícito
 * e subpassos (estável mesmo com stiffness alta). `dtSeconds` é clampado
 * para [0, 1/20]s. Não muta `state`.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  dtSeconds: number,
  options?: SpringOptions,
): SpringState {
  const stiffness = Math.max(
    0,
    finiteOr(options?.stiffness ?? SPRING_DEFAULT_STIFFNESS, SPRING_DEFAULT_STIFFNESS),
  );
  const damping = Math.max(
    0,
    finiteOr(options?.damping ?? SPRING_DEFAULT_DAMPING, SPRING_DEFAULT_DAMPING),
  );
  const dt = clamp(finiteOr(dtSeconds, 0), 0, SPRING_MAX_DT_S);

  let { value, velocity } = state;
  if (dt === 0) return { value, velocity };

  const substeps = Math.max(1, Math.ceil(dt / SPRING_MAX_SUBSTEP_S));
  const subDt = dt / substeps;
  for (let step = 0; step < substeps; step += 1) {
    const accel = -stiffness * (value - target) - damping * velocity;
    velocity += accel * subDt;
    value += velocity * subDt;
  }
  return { value, velocity };
}

/**
 * True quando a mola está perto o bastante do alvo e quase parada.
 * A velocidade tolerada é `epsilon * 10` por segundo (ex.: epsilon 0.001
 * para escala tolera 0.01/s; epsilon 0.1 para graus tolera 1°/s).
 */
export function springSettled(state: SpringState, target: number, epsilon = 0.001): boolean {
  const eps = Math.abs(finiteOr(epsilon, 0.001));
  return Math.abs(state.value - target) <= eps && Math.abs(state.velocity) <= eps * 10;
}

/* ------------------------------------------------------------------ */
/* Squash & stretch sutil (limites duros: escala entre 0.86 e 1.08)    */
/* ------------------------------------------------------------------ */

const SQUASH_MIN_SCALE = 0.86;
const SQUASH_MAX_SCALE = 1.08;

function clampScale(scale: number): number {
  return clamp(scale, SQUASH_MIN_SCALE, SQUASH_MAX_SCALE);
}

/** Intensidade 0..1 suave e saturante para impacto/velocidade. */
function softIntensity(amount: number, scalePxS: number): number {
  const magnitude = Math.abs(finiteOr(amount, 0));
  return 1 - Math.exp(-magnitude / scalePxS);
}

/**
 * Deformação de impacto: chão achata Y e alarga X; parede achata X e
 * alarga Y; teto achata Y menos que o chão. Impacto 0 = {1, 1}.
 */
export function squashForImpact(
  impactSpeed: number,
  axis: "floor" | "wall" | "ceiling",
): { scaleX: number; scaleY: number } {
  const t = softIntensity(impactSpeed, 900);
  if (axis === "wall") {
    return { scaleX: clampScale(1 - 0.14 * t), scaleY: clampScale(1 + 0.08 * t) };
  }
  if (axis === "ceiling") {
    return { scaleX: clampScale(1 + 0.045 * t), scaleY: clampScale(1 - 0.08 * t) };
  }
  return { scaleX: clampScale(1 + 0.08 * t), scaleY: clampScale(1 - 0.14 * t) };
}

/**
 * Estica Y levemente e afina X com a velocidade do arremesso/arrasto.
 * Velocidade 0 = {1, 1}.
 */
export function stretchForSpeed(speed: number): { scaleX: number; scaleY: number } {
  const t = softIntensity(speed, 1400);
  return { scaleX: clampScale(1 - 0.06 * t), scaleY: clampScale(1 + 0.08 * t) };
}

/* ------------------------------------------------------------------ */
/* Easing puro                                                         */
/* ------------------------------------------------------------------ */

export function easeInOutCubic(t: number): number {
  const x = clamp(finiteOr(t, 0), 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const x = clamp(finiteOr(t, 0), 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/** Easing de passeio: acelera e desacelera sem o tranco do cúbico. */
export function easeInOutSine(t: number): number {
  const x = clamp(finiteOr(t, 0), 0, 1);
  return (1 - Math.cos(Math.PI * x)) / 2;
}

/* ------------------------------------------------------------------ */
/* Marcha (gait) sincronizada com a distância percorrida               */
/* ------------------------------------------------------------------ */

/**
 * Quadro do ciclo de passo a partir da DISTÂNCIA andada, não do relógio:
 * quando ela acelera, o passo acelera junto; nas pontas do easing, onde a
 * velocidade tende a zero, o passo para junto — sem patinar no lugar nem
 * trocar de pose a cada 240ms fixos brigando com o crossfade.
 * `stridePx` é o comprimento de um passo completo (dois quadros).
 */
export function gaitFrame(distancePx: number, stridePx: number): 0 | 1 {
  const stride = Math.max(8, finiteOr(stridePx, 46));
  const phase = Math.abs(finiteOr(distancePx, 0)) / (stride / 2);
  return Math.floor(phase) % 2 === 0 ? 0 : 1;
}

/**
 * Balanço vertical contínuo da marcha: sobe no meio de cada passo e volta
 * ao chão na troca de pé, no mesmo ritmo do quadro. Contínuo (seno), sem
 * degrau na troca de pose. `amplitudePx` é o pico do balanço.
 */
export function gaitBob(distancePx: number, stridePx: number, amplitudePx: number): number {
  const stride = Math.max(8, finiteOr(stridePx, 46));
  const amp = Math.max(0, finiteOr(amplitudePx, 0));
  const phase = (Math.abs(finiteOr(distancePx, 0)) / stride) * Math.PI * 2;
  return Math.abs(Math.sin(phase)) * amp;
}

/* ------------------------------------------------------------------ */
/* Sombra no chão                                                      */
/* ------------------------------------------------------------------ */

/**
 * Sombra projetada: no chão scale ~1 e opacity ~0.5; quanto mais alto,
 * menor e mais transparente (pisos scale 0.35, opacity 0.08). Cair rápido
 * escurece um pouco (a sombra "chega" antes dela). Monotônica na altura
 * para uma mesma velocidade de queda.
 */
export function shadowForHeight(
  heightPx: number,
  fallSpeedPxS = 0,
): { scale: number; opacity: number } {
  const height = Math.max(0, finiteOr(heightPx, 0));
  const fall = Math.max(0, finiteOr(fallSpeedPxS, 0));
  const scale = Math.max(0.35, 0.35 + 0.65 * Math.exp(-height / 260));
  const baseOpacity = 0.08 + 0.42 * Math.exp(-height / 300);
  const fallDarkening = 0.08 * (1 - Math.exp(-fall / 1200));
  const opacity = clamp(baseOpacity + fallDarkening, 0.08, 0.58);
  return { scale, opacity };
}

/* ------------------------------------------------------------------ */
/* Velocidade de arremesso suavizada                                   */
/* ------------------------------------------------------------------ */

export interface ThrowSample {
  x: number;
  y: number;
  /** Instante da amostra em milissegundos (ex.: performance.now()). */
  t: number;
}

const THROW_WINDOW_MS = 140;
const THROW_RECENCY_TAU_MS = 70;

/**
 * Velocidade de arremesso a partir das amostras do arrasto: média das
 * velocidades entre amostras consecutivas na janela dos últimos ~140ms,
 * ponderada pelo intervalo e pela recência (amostras recentes pesam mais).
 * Robusta a amostras duplicadas/dt zero; magnitude capada em 2600px/s;
 * menos de 2 amostras aproveitáveis = {0, 0}.
 */
export function throwVelocityFromSamples(samples: Array<{ x: number; y: number; t: number }>): {
  vx: number;
  vy: number;
} {
  const usable = samples
    .filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.t))
    .sort((a, b) => a.t - b.t);
  if (usable.length < 2) return { vx: 0, vy: 0 };

  const latest = usable[usable.length - 1].t;
  const windowed = usable.filter((s) => latest - s.t <= THROW_WINDOW_MS);
  if (windowed.length < 2) return { vx: 0, vy: 0 };

  let weightSum = 0;
  let vxSum = 0;
  let vySum = 0;
  for (let i = 1; i < windowed.length; i += 1) {
    const prev = windowed[i - 1];
    const curr = windowed[i];
    const dtMs = curr.t - prev.t;
    if (dtMs <= 0) continue;
    const ageMs = latest - (prev.t + curr.t) / 2;
    const weight = dtMs * Math.exp(-ageMs / THROW_RECENCY_TAU_MS);
    weightSum += weight;
    vxSum += ((curr.x - prev.x) / (dtMs / 1000)) * weight;
    vySum += ((curr.y - prev.y) / (dtMs / 1000)) * weight;
  }
  if (weightSum === 0) return { vx: 0, vy: 0 };

  let vx = vxSum / weightSum;
  let vy = vySum / weightSum;
  const magnitude = Math.hypot(vx, vy);
  if (magnitude > MAX_THROW_SPEED_PX_S) {
    const scale = MAX_THROW_SPEED_PX_S / magnitude;
    vx *= scale;
    vy *= scale;
  }
  return { vx, vy };
}

/* ------------------------------------------------------------------ */
/* Âncora do balão de fala                                             */
/* ------------------------------------------------------------------ */

export interface BubblePlacementLike {
  vertical: "above" | "below";
  horizontal: "left" | "right";
}

export interface BubbleAnchor {
  x: number;
  y: number;
  placement: BubblePlacementLike;
}

// Folga entre a base do balão e o TOPO da cabeça: o rabinho (6px)
// encosta perto do cabelo sem cobrir cabeça/rosto em nenhum estado.
const BUBBLE_GAP_PX = 18;
const BUBBLE_EDGE_PX = 8;
/** Margem extra para trocar de lado: evita o balão pulando de lado no voo. */
const BUBBLE_FLIP_MARGIN_PX = 28;

/**
 * Posição do balão a partir da MESMA posição do corpo (motion), recalculada
 * a cada frame de voo/quique/aterrissagem — nunca uma posição congelada da
 * abertura. O lado só troca quando o balão sairia da tela (com margem de
 * histerese), então ele acompanha ela sem jitter nem salto de lado.
 */

/**
 * Ponto da cabeça dela em coordenadas da tela, levando em conta a rotação
 * do corpo (giro do arremesso + inclinação) e o squash. O corpo gira em
 * torno da base (transform-origin: center bottom); ancorar o balão no
 * topo do container ignorava isso — girando de lado/de cabeça para baixo,
 * a cabeça estava a ~100px do topo do container e o balão parecia solto
 * no ar, separado dela, mesmo com a âncora "colada" no container.
 */
export function mascotHeadPoint(mascot: {
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg?: number;
  squashX?: number;
  squashY?: number;
}): { x: number; y: number } {
  const width = Math.max(1, finiteOr(mascot.width, 88));
  const height = Math.max(1, finiteOr(mascot.height, 144));
  const squashX = finiteOr(mascot.squashX ?? 1, 1);
  const squashY = finiteOr(mascot.squashY ?? 1, 1);
  // Topo da cabeça no espaço local: meio da largura, ~8% da altura a
  // partir do topo (a figura ocupa o centro do container, object-bottom).
  // Ancorar no centro do rosto fazia a base do balão + rabinho descerem
  // sobre a testa/cabelo dela.
  const localX = width / 2;
  const localY = height * 0.08;
  // Origem da rotação/escala: center bottom.
  const originX = width / 2;
  const originY = height;
  const scaledX = originX + (localX - originX) * squashX;
  const scaledY = originY + (localY - originY) * squashY;
  const rad = (finiteOr(mascot.rotationDeg ?? 0, 0) * Math.PI) / 180;
  const dx = scaledX - originX;
  const dy = scaledY - originY;
  return {
    x: finiteOr(mascot.x, 0) + originX + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: finiteOr(mascot.y, 0) + originY + dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

export function bubbleAnchor(
  mascot: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotationDeg?: number;
    squashX?: number;
    squashY?: number;
  },
  bubble: { width: number; height: number },
  viewport: { width: number; height: number },
  current: BubblePlacementLike,
  options?: { glued?: boolean; avoid?: PatrolRect[] },
): BubbleAnchor {
  // Modo colado (arrasto/arremesso): sem flip de lado e sem clamp na tela.
  // Era o clamp/flip nas bordas que segurava a caixa larga do balão
  // enquanto o corpo seguia voando — balão separado dela no voo e
  // "acima/à direita" na aterrissagem. Colado, o rabinho fica exatamente
  // no centro da cabeça em qualquer posição, mesmo parcialmente fora.
  const head = mascotHeadPoint(mascot);
  if (options?.glued) {
    // Rabinho exatamente sobre a cabeça GIRADA dela (não sobre o topo do
    // container): em qualquer ângulo do voo o balão encosta nela.
    const tailInsetPx = 28;
    return {
      x:
        current.horizontal === "right"
          ? head.x - tailInsetPx
          : head.x - (bubble.width - tailInsetPx),
      y:
        current.vertical === "above"
          ? head.y - bubble.height - BUBBLE_GAP_PX
          : // Abaixo = abaixo dos pés dela, nunca sobre o rosto/corpo.
            mascot.y + mascot.height + BUBBLE_GAP_PX,
      placement: current,
    };
  }
  const aboveY = head.y - bubble.height - BUBBLE_GAP_PX;
  const belowY = mascot.y + mascot.height + BUBBLE_GAP_PX;
  let vertical = current.vertical;
  // Sem margem de histerese no vertical: se "acima" não cabe inteiro, o
  // clamp empurraria o balão para baixo, sobre a cabeça/rosto dela.
  // Não coube acima -> vai para baixo dos pés; não coube abaixo -> acima.
  if (vertical === "above" && aboveY < BUBBLE_EDGE_PX) {
    vertical = "below";
  } else if (
    vertical === "below" &&
    belowY + bubble.height > viewport.height - BUBBLE_EDGE_PX &&
    aboveY >= BUBBLE_EDGE_PX
  ) {
    vertical = "above";
  }

  // O rabinho do balão fica a 28px da borda dele: ancorar pelo rabinho no
  // centro da cabeça dela faz o balão acompanhar o corpo no voo inteiro,
  // em vez de nascer na borda do container e ficar para trás quando o
  // clamp da tela segura a caixa larga do balão.
  const tailInsetPx = 28;
  const headCenterX = head.x;
  const rightX = headCenterX - tailInsetPx;
  const leftX = headCenterX - (bubble.width - tailInsetPx);
  let horizontal = current.horizontal;
  if (
    horizontal === "right" &&
    rightX + bubble.width > viewport.width - BUBBLE_EDGE_PX + BUBBLE_FLIP_MARGIN_PX
  ) {
    horizontal = "left";
  } else if (horizontal === "left" && leftX < BUBBLE_EDGE_PX - BUBBLE_FLIP_MARGIN_PX) {
    horizontal = "right";
  }

  const clampX = (value: number) =>
    clamp(
      value,
      BUBBLE_EDGE_PX,
      Math.max(BUBBLE_EDGE_PX, viewport.width - bubble.width - BUBBLE_EDGE_PX),
    );
  const clampY = (value: number) =>
    clamp(
      value,
      BUBBLE_EDGE_PX,
      Math.max(BUBBLE_EDGE_PX, viewport.height - bubble.height - BUBBLE_EDGE_PX),
    );
  // Balão nunca sobre CTA/barra de catálogo (data-ella-avoid): se a
  // posição preferida cobre um retângulo evitado, tenta os outros
  // lados (acima/abaixo x esquerda/direita) e fica no primeiro livre.
  const avoid = options?.avoid ?? [];
  const overlapsAvoid = (x: number, y: number) =>
    avoid.some(
      (rect) =>
        x < rect.right &&
        x + bubble.width > rect.left &&
        y < rect.bottom &&
        y + bubble.height > rect.top,
    );
  const combos: Array<{
    vertical: "above" | "below";
    horizontal: "left" | "right";
    x: number;
    y: number;
  }> = [
    {
      vertical,
      horizontal,
      x: clampX(horizontal === "right" ? rightX : leftX),
      y: clampY(vertical === "above" ? aboveY : belowY),
    },
    {
      vertical: vertical === "above" ? "below" : "above",
      horizontal,
      x: clampX(horizontal === "right" ? rightX : leftX),
      y: clampY(vertical === "above" ? belowY : aboveY),
    },
    {
      vertical,
      horizontal: horizontal === "right" ? "left" : "right",
      x: clampX(horizontal === "right" ? leftX : rightX),
      y: clampY(vertical === "above" ? aboveY : belowY),
    },
    {
      vertical: vertical === "above" ? "below" : "above",
      horizontal: horizontal === "right" ? "left" : "right",
      x: clampX(horizontal === "right" ? leftX : rightX),
      y: clampY(vertical === "above" ? belowY : aboveY),
    },
  ];
  const chosen = combos.find((combo) => !overlapsAvoid(combo.x, combo.y)) ?? combos[0];
  return {
    x: chosen.x,
    y: chosen.y,
    placement: { vertical: chosen.vertical, horizontal: chosen.horizontal },
  };
}

/**
 * Ponto de pausa da patrulha: sair parcialmente da tela é charme de
 * passagem, mas estacionada ela mantém pelo menos `minVisibleRatio` do
 * corpo visível (padrão 75%).
 */
export function clampPatrolLeft(
  left: number,
  mascotWidth: number,
  viewportWidth: number,
  minVisibleRatio = 1,
): number {
  // Padrão 100% visível: a figura ocupa só o centro do container, então
  // esconder 25% do container cortava metade do corpo dela na prática.
  const maxHidden = mascotWidth * (1 - clamp(minVisibleRatio, 0, 1));
  return clamp(left, -maxHidden, viewportWidth - mascotWidth + maxHidden) + 0;
}

export interface PatrolRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** True se o ponto de pausa (com folga) não cobre nenhum retângulo evitado. */
export function patrolSpotIsClear(
  spot: { left: number; top: number },
  mascot: { width: number; height: number },
  avoid: PatrolRect[],
  padPx = 8,
): boolean {
  return avoid.every(
    (rect) =>
      spot.left + mascot.width + padPx <= rect.left ||
      spot.left - padPx >= rect.right ||
      spot.top + mascot.height + padPx <= rect.top ||
      spot.top - padPx >= rect.bottom,
  );
}

/**
 * Caminho da patrulha livre: não basta o ponto de pausa estar fora dos
 * CTAs/WhatsApp/navegação — o trajeto em linha reta também não pode
 * passar por cima deles. Amostra o segmento a cada ~24px.
 */
export function patrolPathIsClear(
  start: { left: number; top: number },
  spot: { left: number; top: number },
  mascot: { width: number; height: number },
  avoid: PatrolRect[],
  padPx = 8,
): boolean {
  const distance = Math.hypot(spot.left - start.left, spot.top - start.top);
  const steps = Math.max(1, Math.ceil(distance / 24));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const point = {
      left: start.left + (spot.left - start.left) * t,
      top: start.top + (spot.top - start.top) * t,
    };
    if (!patrolSpotIsClear(point, mascot, avoid, padPx)) return false;
  }
  return true;
}

/**
 * Balão de brincadeira não some no meio do voo: se o auto-hide vencer
 * enquanto ela ainda está sendo arremessada, adia até pousar (o pouso
 * mostra a frase final e reinicia o relógio).
 */
export function shouldDeferBubbleHide(isThrowing: boolean): boolean {
  return isThrowing;
}
