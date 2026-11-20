// Schmaler Fortschrittsbalken für Füllstände (RAM, VRAM, Speicherplatz, Kernauslastung).

interface MeterProps {
  /** 0–100; null = nicht messbar (leerer, gestrichelter Balken) */
  percent: number | null;
  label?: string;
  value?: string;
  /** Ab diesem Wert wird der Balken als Warnung dargestellt */
  warnAt?: number;
  size?: "sm" | "md";
}

export function Meter({ percent, label, value, warnAt = 90, size = "md" }: MeterProps) {
  const p = percent == null ? null : Math.max(0, Math.min(100, percent));
  const warn = p != null && p >= warnAt;
  return (
    <div className={`dc-meter dc-meter--${size}`}>
      {(label || value) && (
        <div className="dc-meter__head">
          {label && <span className="dc-meter__label">{label}</span>}
          {value && <span className="dc-meter__value">{value}</span>}
        </div>
      )}
      <div
        className={p == null ? "dc-meter__track is-na" : "dc-meter__track"}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p ?? undefined}
        aria-label={label}
      >
        {p != null && <div className={warn ? "dc-meter__fill is-warn" : "dc-meter__fill"} style={{ width: `${p}%` }} />}
      </div>
    </div>
  );
}
