// Säulendiagramm (SVG) für Spielzeit pro Tag/Woche/Monat.
// - eine Serie, eine Y-Achse, 4px abgerundete Säulenköpfe an der Grundlinie
// - Hover über die gesamte Spaltenbreite → Infofeld mit exaktem Wert
import { useLayoutEffect, useRef, useState } from "react";
import { t } from "../../lib/i18n";

export interface BarDatum {
  /** Beschriftung unter der Säule (kurz) */
  label: string;
  /** Noch kürzere Beschriftung, wenn der Platz für `label` nicht reicht (z. B. „M“ statt „Mo“) */
  shortLabel?: string;
  /** Ausführliche Bezeichnung im Infofeld */
  title: string;
  value: number;
  /** Hervorheben (z. B. „heute“) */
  current?: boolean;
}

interface BarChartProps {
  data: BarDatum[];
  height?: number;
  format: (v: number) => string;
  /** Achsenwerte (kurz) */
  formatAxis?: (v: number) => string;
  /** Feste Obergrenze; sonst automatisch */
  max?: number;
  /** Nur jede n-te Beschriftung anzeigen (bei vielen Säulen) */
  labelEvery?: number;
  ariaLabel: string;
  /** Klick auf eine Säule (z. B. Details zu diesem Tag) */
  onSelect?: (index: number) => void;
}

const PAD = { top: 10, right: 44, bottom: 22, left: 0 };

/** Feinere „schöne“ Obergrenze (1, 1,5, 2, 3, 4, 5, 6, 8, 10 × 10ⁿ), damit Säulen den Platz nutzen. */
function niceFine(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const step = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((s) => f <= s) ?? 10;
  return step * exp;
}

export function BarChart({ data, height = 200, format, formatAxis = format, max, labelEvery = 1, ariaLabel, onSelect }: BarChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Obergrenze in „schönen“ Stunden- bzw. Minuten-Schritten
  const dataMax = Math.max(0, ...data.map((d) => d.value));
  const top = max ?? (dataMax >= 3600 ? niceFine(dataMax / 3600) * 3600 : niceFine(Math.max(dataMax, 600) / 60) * 60);
  const w = Math.max(0, width - PAD.left - PAD.right);
  const h = height - PAD.top - PAD.bottom;
  const slot = data.length ? w / data.length : 0;
  const gap = Math.min(6, slot * 0.25);
  const barW = Math.max(1, slot - gap);
  const y = (v: number) => PAD.top + h - (Math.min(v, top) / top) * h;
  const radius = Math.min(4, barW / 2);

  // Beschriftungen dürfen sich nicht überlappen: erst kürzere Form, dann nur jede n-te
  const labelPx = (labels: string[]) => Math.max(0, ...labels.map((l) => l.length)) * 6 + 4;
  const fits = (labels: string[]) => labelPx(labels) <= slot * labelEvery;
  const useShort = !fits(data.map((d) => d.label)) && data.some((d) => d.shortLabel);
  const shown = data.map((d) => (useShort ? (d.shortLabel ?? d.label) : d.label));
  const every = slot > 0 ? Math.max(labelEvery, Math.ceil(labelPx(shown) / slot)) : labelEvery;

  /** Säule mit abgerundeten oberen Ecken, unten gerade auf der Grundlinie */
  const barPath = (x: number, v: number) => {
    const yTop = y(v);
    const height = PAD.top + h - yTop;
    if (height <= 0) return "";
    const r = Math.min(radius, height);
    return `M${x},${PAD.top + h}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + barW - r}Q${x + barW},${yTop} ${x + barW},${yTop + r}V${PAD.top + h}Z`;
  };

  const grid = [0, 0.5, 1].map((f) => top * f);
  const hovered = hover != null ? data[hover] : null;

  return (
    <div className="dc-chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
          {grid.map((g) => (
            <g key={g}>
              <line x1={PAD.left} x2={PAD.left + w} y1={y(g)} y2={y(g)} className="dc-chart__grid" />
              <text x={PAD.left + w + 8} y={y(g) + 4} className="dc-chart__axis">
                {formatAxis(g)}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const x = PAD.left + i * slot + gap / 2;
            const active = hover === i;
            return (
              <g
                key={i}
                onMouseEnter={() => setHover(i)}
                onClick={onSelect ? () => onSelect(i) : undefined}
                className={onSelect ? "dc-bar__hit is-clickable" : undefined}
                role={onSelect ? "button" : undefined}
                tabIndex={onSelect ? 0 : undefined}
                aria-label={onSelect ? t("{title}: {value} – Details anzeigen", { title: d.title, value: format(d.value) }) : undefined}
                onKeyDown={onSelect ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(i)) : undefined}
                onFocus={onSelect ? () => setHover(i) : undefined}
              >
                {/* Unsichtbare Trefferfläche über die volle Höhe */}
                <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={h} fill="transparent" />
                {active && <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={h} className="dc-bar__hover" />}
                <path
                  d={barPath(x, d.value)}
                  className={d.current ? "dc-bar dc-bar--current" : "dc-bar"}
                  opacity={hover == null || active ? 1 : 0.55}
                />
                {i % every === 0 && (
                  <text x={x + barW / 2} y={height - 5} textAnchor="middle" className="dc-chart__axis">
                    {shown[i]}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}

      {hovered && hover != null && (
        <div
          className="dc-chart__tip"
          style={{ left: Math.min(Math.max(PAD.left + hover * slot + slot / 2, 70), Math.max(70, w - 60)), top: Math.max(0, y(hovered.value) - 8) }}
        >
          <span className="dc-chart__tiptime">{hovered.title}</span>
          <span className="dc-chart__tiprow">
            <b>{format(hovered.value)}</b>
          </span>
          {onSelect && <span className="dc-chart__tiphint">{t("Klicken für Details")}</span>}
        </div>
      )}
    </div>
  );
}
