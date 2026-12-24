import { useMemo } from "react";

/**
 * Neve forte de Natal: 260 flocos CSS em 3 camadas (fundo pequeno/lento,
 * meio, frente grande/rápido com leve desfoque). Só transform/opacity
 * (GPU, sem travar mobile), sem clique e sem cobrir leitura: flocos
 * translúcidos com contorno azulado suave, visíveis no fundo escuro e claro.
 * No celular os flocos extras somem (restam 160) para manter a fluidez.
 * Com reduced-motion os flocos ficam parados e visíveis.
 */
export function ChristmasSnow() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 260 }, (_, i) => {
        const layer = i % 10 < 5 ? 0 : i % 10 < 8 ? 1 : 2; // 50% fundo, 30% meio, 20% frente
        const size = layer === 0 ? 3 + ((i * 7) % 4) : layer === 1 ? 6 + ((i * 7) % 6) : 10 + ((i * 7) % 8);
        return {
          left: (i * 61.803) % 100,
          size,
          duration: layer === 0 ? 11 + ((i * 13) % 6) : layer === 1 ? 8 + ((i * 13) % 5) : 5.5 + ((i * 13) % 4),
          delay: -(((i * 29) % 160) / 10),
          drift: ((i * 17) % 90) - 45,
          sway: 14 + ((i * 11) % 26),
          top: (i * 37) % 96,
          opacity: layer === 0 ? 0.55 + ((i * 3) % 4) * 0.1 : layer === 1 ? 0.75 + ((i * 3) % 3) * 0.1 : 0.85,
          blur: layer === 2 ? 1.2 : 0,
        };
      }),
    [],
  );
  return (
    <div aria-hidden="true" className="christmas-snow pointer-events-none fixed inset-0 z-[9997] overflow-hidden">
      <style>{`
        @keyframes decode-snow-fall {
          0% { transform: translate3d(0, -6vh, 0); }
          25% { transform: translate3d(calc(var(--drift) * .4 + var(--sway)), 26vh, 0); }
          50% { transform: translate3d(calc(var(--drift) * .65 - var(--sway)), 54vh, 0); }
          75% { transform: translate3d(calc(var(--drift) * .85 + var(--sway)), 82vh, 0); }
          100% { transform: translate3d(var(--drift), 112vh, 0); }
        }
        .christmas-snow span { position:absolute; top:0; border-radius:9999px; background:#fff;
          box-shadow:0 0 8px rgba(255,255,255,.95),0 0 3px rgba(147,197,253,.95),0 1px 4px rgba(71,113,160,.45);
          animation: decode-snow-fall linear infinite; will-change: transform; }
        @media (max-width: 640px) { .christmas-snow span:nth-child(n+162) { display:none; } }
        @media (prefers-reduced-motion: reduce) { .christmas-snow span { animation:none; top:var(--flake-top); } }
      `}</style>
      {flakes.map((f, i) => (
        <span
          key={i}
          style={
            {
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              filter: f.blur ? `blur(${f.blur}px)` : undefined,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--drift": `${f.drift}px`,
              "--sway": `${f.sway}px`,
              "--flake-top": `${f.top}vh`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Gorro de Natal sobre a foto da Ella, sem tocar no rosto. */
export function SantaHat({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 70" aria-hidden="true" className={className}>
      <path d="M18 58 Q30 12 72 8 Q88 8 84 24 Q96 30 88 42 Q70 30 58 44 L34 62 Z" fill="#C62828" />
      <rect x="12" y="52" width="58" height="13" rx="6.5" fill="#FFFFFF" transform="rotate(-8 41 58)" />
      <circle cx="86" cy="40" r="10" fill="#FFFFFF" />
    </svg>
  );
}
