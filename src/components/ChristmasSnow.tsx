import { useMemo } from "react";

/** Neve leve: 140 flocos CSS, sem clique, some com reduced-motion. */
export function ChristmasSnow() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 140 }, (_, i) => ({
        left: (i * 37) % 100,
        size: 4 + ((i * 7) % 7),
        duration: 9 + ((i * 13) % 8),
        delay: -((i * 11) % 12),
        drift: ((i * 17) % 40) - 20,
        top: (i * 29) % 92,
        opacity: 0.55 + ((i * 3) % 5) * 0.11,
      })),
    [],
  );
  return (
    <div aria-hidden="true" className="christmas-snow pointer-events-none fixed inset-0 z-[9997] overflow-hidden">
      <style>{`
        @keyframes decode-snow-fall { to { transform: translate3d(var(--drift), 110vh, 0); } }
        .christmas-snow span { position:absolute; top:-4vh; border-radius:9999px; background:#fff; box-shadow:0 0 6px rgba(255,255,255,.9),0 0 2px rgba(186,230,253,.9);
          animation: decode-snow-fall linear infinite; will-change: transform; }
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
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--drift": `${f.drift}px`,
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
