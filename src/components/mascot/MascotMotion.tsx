import type { CSSProperties, ReactNode } from "react";
import type { MascotState } from "./mascot-controller";
import "./mascot.css";

/** Rendering adapter: a future framed sprite can replace this without changing interactions. */
export function MascotMotion({
  state,
  active,
  offset,
  children,
}: {
  state: MascotState;
  active: boolean;
  offset: { x: number; y: number };
  children: ReactNode;
}) {
  return (
    <div
      className="mascot-orientation"
      style={
        {
          "--mascot-x": `${offset.x}px`,
          "--mascot-y": `${offset.y}px`,
          "--mascot-lean": `${offset.x * 0.3}deg`,
        } as CSSProperties
      }
    >
      <div className="mascot-motion" data-motion={state} data-paused={!active}>
        <span className="mascot-ground" aria-hidden="true" />
        <div className="mascot-sprite">{children}</div>
      </div>
    </div>
  );
}
