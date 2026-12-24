import { useMemo } from "react";

/** Neve leve: 36 flocos CSS, sem clique, some com reduced-motion. */
export function ChristmasSnow() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: (i * 37) % 100,
        size: 3 + ((i * 7) % 5),
        duration: 9 + ((i * 13) % 8),
        delay: -((i * 11) % 12),
        drift: ((i * 17) % 40) - 20,
        opacity: 0.35 + ((i * 3) % 5) * 0.12,
      })),
    [],
  );
  return (
    <div aria-hidden="true" className="christmas-snow pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      <style>{`
        @keyframes decode-snow-fall { to { transform: translate3d(var(--drift), 110vh, 0); } }
        .christmas-snow span { position:absolute; top:-4vh; border-radius:9999px; background:#fff;
          animation: decode-snow-fall linear infinite; will-change: transform; }
        @media (prefers-reduced-motion: reduce) { .christmas-snow { display:none; } }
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
