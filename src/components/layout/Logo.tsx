import { useId } from "react";

/**
 * DARKCORE-Logo „Reaktor“ als Vektorgrafik (gleiches Motiv wie das App-Icon, Quelle: design/logo-mark.svg).
 * Die Ringe folgen der gewählten Akzentfarbe oder dem Farbverlauf. `awake`: Belohnung für den Rang CORE, der Reaktor läuft.
 */
export function Logo({ size = 24, awake }: { size?: number; awake?: boolean }) {
  const id = useId();
  return (
    <svg className={awake ? "dc-logo is-awake" : "dc-logo"} width={size} height={size} viewBox="0 0 100 100" aria-hidden data-tauri-drag-region>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={16} y1={20} x2={84} y2={80}>
        {[1, 2, 3].map((i) => (
          <stop key={i} offset={(i - 1) / 2} style={{ stopColor: `var(--dc-grad-${i}, var(--dc-accent))` }} />
        ))}
      </linearGradient>
      <g className="dc-logo__arcs" fill="none" stroke={`url(#${id})`} strokeWidth={9} strokeLinecap="round">
        <path d="M55.2 20.5 A30 30 0 0 1 78.2 60.3" />
        <path d="M73 69.3 A30 30 0 0 1 27 69.3" />
        <path d="M21.8 60.3 A30 30 0 0 1 44.8 20.5" />
      </g>
      <circle className="dc-logo__core" cx="50" cy="50" r="12" fill="#F2F2F2" />
    </svg>
  );
}
