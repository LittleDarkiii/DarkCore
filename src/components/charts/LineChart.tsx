// Leichtgewichtiges Live-Liniendiagramm (SVG) für die letzten N Messpunkte.
// - eine Y-Achse, dünne 2px-Linien, dezentes Raster
// - Hover: Fadenkreuz + Infofeld mit exakten Werten
// - ab 2 Serien: Legende (Farbe ist nie die einzige Kennzeichnung)
import { useId, useLayoutEffect, useRef, useState } from "react";
import { t } from "../../lib/i18n";

export interface ChartSeries {
  label: string;
  /** CSS-Farbe, z. B. "var(--dc-chart-1)" */
  color: string;
  /** Ältester Wert zuerst; null = Messlücke */
  values: (number | null)[];
}

interface LineChartProps {
  series: ChartSeries[];
  /** Feste Obergrenze (z. B. 100 für Prozent). Ohne Angabe: automatisch aus den Daten. */
  max?: number;
  /** Rundung der automatischen Obergrenze (Standard: Zehnersystem; für Datenraten niceBytes) */
  nice?: (v: number) => number;
  /** Anzahl Messpunkte im Fenster (rechts = jetzt) */
  slots: number;
  height?: number;
  format: (v: number) => string;
  /** Name der Messgröße für Screenreader */
  ariaLabel: string;
  /** Beschriftung links/rechts unter dem Diagramm (Standard: „vor N s“ / „jetzt“) */
  axisStart?: string;
  axisEnd?: string;
  /** Zeitangabe im Infofeld für einen Messpunkt (Standard: „vor N s“) */
  slotLabel?: (slot: number) => string;
}

const PAD = { top: 10, right: 52, bottom: 18, left: 0 };

/** Runde „schöne“ Obergrenze für automatische Skalen (1, 2, 5 × 10ⁿ). */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}

/** Wie niceMax, aber für Datenmengen (Einheiten in 1024er-Schritten): ergibt z. B. 200 KB/s statt 195 KB/s. */
export function niceBytes(v: number): number {
  if (v <= 0) return 1024;
  const unit = Math.pow(1024, Math.max(0, Math.floor(Math.log(v) / Math.log(1024))));
  return niceMax(v / unit) * unit;
}

export function LineChart({
  series,
  max,
  nice = niceMax,
  slots,
  height = 140,
  format,
  ariaLabel,
  axisStart,
  axisEnd,
  slotLabel,
}: LineChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dataMax = Math.max(0, ...series.flatMap((s) => s.values.filter((v): v is number => v != null)));
  const top = max ?? nice(dataMax * 1.1);
  const w = Math.max(0, width - PAD.left - PAD.right);
  const h = height - PAD.top - PAD.bottom;
  const step = slots > 1 ? w / (slots - 1) : w;
  // Neueste Werte rechtsbündig: Index i einer Serie mit n Werten liegt bei Slot (slots - n + i)
  const x = (slot: number) => PAD.left + slot * step;
  const y = (v: number) => PAD.top + h - (Math.min(v, top) / top) * h;

  /** Zerlegt eine Serie in zusammenhängende Stücke (Lücken = keine Messung, z. B. PC aus). */
  const segmentsOf = (values: (number | null)[]) => {
    const offset = slots - values.length;
    const segments: [number, number][][] = [];
    let current: [number, number][] = [];
    values.forEach((v, i) => {
      if (v == null) {
        if (current.length) segments.push(current);
        current = [];
      } else {
        current.push([x(offset + i), y(v)]);
      }
    });
    if (current.length) segments.push(current);
    return segments;
  };
  const linePath = (seg: [number, number][]) =>
    seg.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
  /** Fläche je Stück einzeln schließen – sonst würde sie über Lücken hinweg gespannt. */
  const areaPath = (seg: [number, number][]) =>
    `${linePath(seg)}L${seg[seg.length - 1]![0].toFixed(1)},${y(0)}L${seg[0]![0].toFixed(1)},${y(0)}Z`;

  const grid = [0, 0.5, 1].map((f) => top * f);
  const longest = Math.max(0, ...series.map((s) => s.values.length));

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const slot = Math.round((e.clientX - rect.left - PAD.left) / step);
    const first = slots - longest;
    setHover(slot >= first && slot < slots ? slot : null);
  };

  const hoverValues =
    hover == null
      ? []
      : series.map((s) => ({ s, v: s.values[hover - (slots - s.values.length)] ?? null }));
  const secondsAgo = hover == null ? 0 : slots - 1 - hover;

  return (
    <div className="dc-chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        >
          <defs>
            {series.map((s, i) => (
              <linearGradient key={i} id={`dc-fill-${uid}-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={series.length === 1 ? 0.22 : 0.1} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>

          {/* Raster + Achsenbeschriftung rechts */}
          {grid.map((g) => (
            <g key={g}>
              <line x1={PAD.left} x2={PAD.left + w} y1={y(g)} y2={y(g)} className="dc-chart__grid" />
              <text x={PAD.left + w + 8} y={y(g) + 4} className="dc-chart__axis">
                {format(g)}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={height - 3} className="dc-chart__axis">
            {axisStart ?? t("vor {slots} s", { slots })}
          </text>
          <text x={PAD.left + w} y={height - 3} className="dc-chart__axis" textAnchor="end">
            {axisEnd ?? "jetzt"}
          </text>

          {/* Flächen + Linien */}
          {series.map((s, i) => {
            const segments = segmentsOf(s.values);
            return (
              <g key={s.label}>
                {segments
                  .filter((seg) => seg.length > 1)
                  .map((seg, k) => (
                    <path key={`a${k}`} d={areaPath(seg)} fill={`url(#dc-fill-${uid}-${i})`} />
                  ))}
                <path
                  d={segments.map(linePath).join("")}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {/* Einzelne Messpunkte zwischen Lücken als Punkt zeigen, sonst wären sie unsichtbar */}
                {segments
                  .filter((seg) => seg.length === 1)
                  .map((seg, k) => (
                    <circle key={`p${k}`} cx={seg[0]![0]} cy={seg[0]![1]} r={2.5} fill={s.color} />
                  ))}
              </g>
            );
          })}

          {/* Hover-Fadenkreuz */}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + h} className="dc-chart__cross" />
              {hoverValues.map(({ s, v }) =>
                v == null ? null : (
                  <circle key={s.label} cx={x(hover)} cy={y(v)} r={4} fill={s.color} stroke="var(--dc-bg-card)" strokeWidth={2} />
                ),
              )}
            </g>
          )}
        </svg>
      )}

      {hover != null && (
        <div
          className="dc-chart__tip"
          style={{
            left: Math.min(Math.max(x(hover), 70), Math.max(70, w - 70)),
          }}
        >
          <span className="dc-chart__tiptime">
            {slotLabel ? slotLabel(hover) : secondsAgo === 0 ? "jetzt" : t("vor {secondsAgo} s", { secondsAgo })}
          </span>
          {hoverValues.map(({ s, v }) => (
            <span key={s.label} className="dc-chart__tiprow">
              <i style={{ background: s.color }} />
              {series.length > 1 && <span>{s.label}</span>}
              <b>{v == null ? "—" : format(v)}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Legende für Diagramme mit mehreren Serien. */
export function ChartLegend({ items }: { items: { label: string; color: string; value?: string }[] }) {
  return (
    <div className="dc-legend">
      {items.map((it) => (
        <span key={it.label} className="dc-legend__item">
          <i style={{ background: it.color }} />
          {it.label}
          {it.value && <b>{it.value}</b>}
        </span>
      ))}
    </div>
  );
}
