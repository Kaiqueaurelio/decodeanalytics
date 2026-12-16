import type { MascotPose } from "./tips";

/**
 * Ella em pixel art (SVG com grade 20x28, bordas duras), no espírito do
 * mascote de referência, mas com a identidade dela: cabelo ruivo longo,
 * moletom azul-noite da Decode com zíper ciano. Os olhos/boca mudam com o
 * estado da brincadeira (voando, tonta, óculos ao aterrissar etc.).
 * O avatar fotográfico continua sendo usado no chat (EllaAvatar).
 */

export type MascotExpression = "normal" | "happy" | "cool" | "dizzy" | "scared" | "flying";

const HAIR = "#C2410C";
const HAIR_LIGHT = "#EA580C";
const HAIR_DARK = "#9A3412";
const SKIN = "#F2C49B";
const SKIN_SHADE = "#E0A878";
const HOODIE = "#232E6B";
const HOODIE_DARK = "#171F4D";
const CYAN = "#22D3EE";
const PANTS = "#1F2937";
const SHOE = "#F8FAFC";
const DARK = "#111827";
const BLUSH = "#F9A8B8";
const MOUTH = "#9A3412";

type Px = { x: number; y: number; w?: number; h?: number; fill: string };

function rects(list: Px[]) {
  return list.map((p, i) => (
    <rect key={i} x={p.x} y={p.y} width={p.w ?? 1} height={p.h ?? 1} fill={p.fill} />
  ));
}

function Eyes({ expression }: { expression: MascotExpression }) {
  switch (expression) {
    case "cool":
      // Óculos de sol de aterrissagem perfeita
      return (
        <g>
          {rects([
            { x: 5, y: 7, w: 10, h: 1, fill: DARK },
            { x: 5, y: 8, w: 4, h: 2, fill: DARK },
            { x: 11, y: 8, w: 4, h: 2, fill: DARK },
            { x: 6, y: 8, w: 2, fill: CYAN },
            { x: 12, y: 8, w: 2, fill: CYAN },
          ])}
        </g>
      );
    case "dizzy":
      // Olhos X_X depois da batida
      return (
        <g>
          {rects([
            { x: 6, y: 7, fill: DARK },
            { x: 8, y: 7, fill: DARK },
            { x: 7, y: 8, fill: DARK },
            { x: 6, y: 9, fill: DARK },
            { x: 8, y: 9, fill: DARK },
            { x: 12, y: 7, fill: DARK },
            { x: 14, y: 7, fill: DARK },
            { x: 13, y: 8, fill: DARK },
            { x: 12, y: 9, fill: DARK },
            { x: 14, y: 9, fill: DARK },
          ])}
        </g>
      );
    case "scared":
      return (
        <g>
          {rects([
            { x: 6, y: 7, w: 3, h: 3, fill: "#FFFFFF" },
            { x: 12, y: 7, w: 3, h: 3, fill: "#FFFFFF" },
            { x: 7, y: 8, fill: DARK },
            { x: 13, y: 8, fill: DARK },
            { x: 6, y: 6, w: 3, fill: HAIR_DARK },
            { x: 12, y: 6, w: 3, fill: HAIR_DARK },
          ])}
        </g>
      );
    case "happy":
    case "flying":
      // Olhos felizes ^^
      return (
        <g>
          {rects([
            { x: 6, y: 8, fill: DARK },
            { x: 7, y: 7, fill: DARK },
            { x: 8, y: 8, fill: DARK },
            { x: 12, y: 8, fill: DARK },
            { x: 13, y: 7, fill: DARK },
            { x: 14, y: 8, fill: DARK },
          ])}
        </g>
      );
    default:
      return (
        <g>
          {rects([
            { x: 7, y: 7, w: 1, h: 3, fill: DARK },
            { x: 13, y: 7, w: 1, h: 3, fill: DARK },
            { x: 7, y: 7, fill: "#FFFFFF" },
            { x: 13, y: 7, fill: "#FFFFFF" },
          ])}
        </g>
      );
  }
}

function Mouth({ expression }: { expression: MascotExpression }) {
  switch (expression) {
    case "scared":
      return <g>{rects([{ x: 10, y: 11, w: 2, h: 2, fill: MOUTH }])}</g>;
    case "dizzy":
      return (
        <g>
          {rects([
            { x: 8, y: 12, fill: MOUTH },
            { x: 9, y: 11, fill: MOUTH },
            { x: 10, y: 12, fill: MOUTH },
            { x: 11, y: 11, fill: MOUTH },
            { x: 12, y: 12, fill: MOUTH },
          ])}
        </g>
      );
    case "flying":
    case "happy":
    case "cool":
      return (
        <g>
          {rects([
            { x: 8, y: 11, fill: MOUTH },
            { x: 12, y: 11, fill: MOUTH },
            { x: 9, y: 12, w: 3, fill: MOUTH },
          ])}
        </g>
      );
    default:
      return (
        <g>
          {rects([
            { x: 9, y: 11, fill: MOUTH },
            { x: 10, y: 12, w: 2, fill: MOUTH },
            { x: 12, y: 11, fill: MOUTH },
          ])}
        </g>
      );
  }
}

export function EllaPixelMascot({
  expression = "normal",
  pose = "idle",
  className,
}: {
  expression?: MascotExpression;
  pose?: MascotPose;
  className?: string;
}) {
  const armsUp = pose === "jump" || expression === "flying" || expression === "scared";
  const walking = pose === "walk" || pose === "run";

  return (
    <svg
      viewBox="0 0 20 28"
      className={className}
      role="img"
      aria-label="Mascote Ella Ribeiro em pixel art"
      shapeRendering="crispEdges"
      style={{ imageRendering: "pixelated" }}
    >
      {/* Cabelo longo atrás do corpo */}
      {rects([
        { x: 5, y: 1, w: 10, fill: HAIR },
        { x: 4, y: 2, w: 12, h: 2, fill: HAIR },
        { x: 3, y: 4, w: 3, h: 13, fill: HAIR },
        { x: 14, y: 4, w: 3, h: 13, fill: HAIR },
        { x: 3, y: 17, w: 2, h: 2, fill: HAIR_DARK },
        { x: 15, y: 17, w: 2, h: 2, fill: HAIR_DARK },
        { x: 4, y: 4, w: 1, h: 10, fill: HAIR_LIGHT },
        { x: 15, y: 5, w: 1, h: 8, fill: HAIR_LIGHT },
      ])}
      {/* Rosto */}
      {rects([
        { x: 6, y: 4, w: 8, h: 9, fill: SKIN },
        { x: 6, y: 4, w: 8, h: 2, fill: HAIR },
        { x: 5, y: 5, w: 2, h: 3, fill: HAIR },
        { x: 13, y: 5, w: 2, h: 3, fill: HAIR },
        { x: 8, y: 3, w: 4, fill: HAIR_LIGHT },
        // Presilha ciano da Decode
        { x: 13, y: 3, w: 2, fill: CYAN },
        { x: 14, y: 4, fill: CYAN },
        // Bochechas
        { x: 6, y: 10, w: 2, fill: BLUSH },
        { x: 12, y: 10, w: 2, fill: BLUSH },
        // Pescoço
        { x: 9, y: 13, w: 2, fill: SKIN_SHADE },
      ])}
      <Eyes expression={expression} />
      <Mouth expression={expression} />

      {/* Braços */}
      {armsUp
        ? rects([
            { x: 2, y: 10, w: 2, h: 2, fill: SKIN },
            { x: 3, y: 12, w: 2, h: 3, fill: HOODIE },
            { x: 16, y: 10, w: 2, h: 2, fill: SKIN },
            { x: 15, y: 12, w: 2, h: 3, fill: HOODIE },
          ])
        : walking
          ? rects([
              { x: 3, y: 15, w: 2, h: 4, fill: HOODIE },
              { x: 3, y: 19, w: 2, h: 2, fill: SKIN },
              { x: 15, y: 14, w: 2, h: 4, fill: HOODIE },
              { x: 15, y: 18, w: 2, h: 2, fill: SKIN },
            ])
          : rects([
              { x: 4, y: 15, w: 2, h: 5, fill: HOODIE },
              { x: 4, y: 20, w: 2, h: 2, fill: SKIN },
              { x: 14, y: 15, w: 2, h: 5, fill: HOODIE },
              { x: 14, y: 20, w: 2, h: 2, fill: SKIN },
            ])}

      {/* Moletom azul-noite com zíper e bolso ciano */}
      {rects([
        { x: 6, y: 14, w: 8, h: 7, fill: HOODIE },
        { x: 6, y: 20, w: 8, fill: HOODIE_DARK },
        { x: 10, y: 14, w: 1, h: 7, fill: CYAN },
        { x: 7, y: 18, w: 2, fill: HOODIE_DARK },
        { x: 12, y: 18, w: 2, fill: HOODIE_DARK },
        { x: 8, y: 15, w: 1, fill: CYAN },
      ])}

      {/* Calça e tênis */}
      {walking
        ? rects([
            { x: 6, y: 21, w: 3, h: 4, fill: PANTS },
            { x: 11, y: 21, w: 3, h: 3, fill: PANTS },
            { x: 5, y: 25, w: 4, h: 2, fill: SHOE },
            { x: 11, y: 24, w: 4, h: 2, fill: SHOE },
            { x: 5, y: 26, w: 4, fill: CYAN },
            { x: 11, y: 25, w: 4, fill: CYAN },
          ])
        : rects([
            { x: 6, y: 21, w: 3, h: 4, fill: PANTS },
            { x: 11, y: 21, w: 3, h: 4, fill: PANTS },
            { x: 5, y: 25, w: 4, h: 2, fill: SHOE },
            { x: 11, y: 25, w: 4, h: 2, fill: SHOE },
            { x: 5, y: 26, w: 4, fill: CYAN },
            { x: 11, y: 26, w: 4, fill: CYAN },
          ])}
    </svg>
  );
}
