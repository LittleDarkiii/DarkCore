// Rang-Icons als Vektorgrafik. Familie: In jedem sitzt der Kern aus dem DARKCORE-Logo – mit jedem Rang brennt er heller
// und das Gehäuse öffnet sich weiter. Die Umrisse sind je Rang verschieden, damit man sie auch in 20 px erkennt.
import { useId, type ReactNode } from "react";
import { divisionOf, RANK_COLORS, rankLabel, rankOf, type RankName } from "./ranks";
import "./ranks.css";

type P = [angle: number, radius: number];
/** Vieleck aus Winkeln (0° = oben, im Uhrzeigersinn) und Radien um die Mitte (50, 48) */
const poly = (points: P[]) =>
  points
    .map(([a, r], i) => {
      const rad = ((a - 90) * Math.PI) / 180;
      return `${i ? "L" : "M"}${(50 + r * Math.cos(rad)).toFixed(2)} ${(48 + r * Math.sin(rad)).toFixed(2)}`;
    })
    .join("") + "Z";
/** Dasselbe Muster `n`-mal rundherum */
const around = (n: number, pattern: P[], start = 0) => poly(Array.from({ length: n }, (_, i) => pattern.map(([a, r]) => [start + (360 / n) * i + a, r] as P)).flat());
const mirror = (right: P[]) => poly([...right, ...[...right].reverse().map(([a, r]) => [-a, r] as P)]);

interface Shape {
  /** Gehäuse, von hinten nach vorn */
  back?: string;
  body: string;
  inner: string;
  /** Halbmesser des Kerns */
  core: number;
  glow: number;
  extra?: (light: string) => ReactNode;
}

const SHAPES: Record<Exclude<RankName, "CORE">, Shape> = {
  // Schlichte, geschlossene Platte mit Nieten
  IRON: {
    body: around(6, [[0, 36], [8, 34]]),
    inner: around(6, [[0, 25]]),
    core: 5,
    glow: 0,
    extra: (c) => [30, 90, 150, 210, 270, 330].map((a) => <circle key={a} cx={50 + 27 * Math.sin((a * Math.PI) / 180)} cy={48 - 27 * Math.cos((a * Math.PI) / 180)} r={1.8} fill={c} opacity={0.7} />),
  },
  // Wappenschild
  BRONZE: { body: mirror([[0, 32], [42, 42], [62, 37], [118, 33], [180, 42]]), inner: mirror([[0, 21], [46, 28], [116, 21], [180, 28]]), core: 6, glow: 0.12 },
  // Raute mit Seitenklingen
  SILVER: { back: mirror([[62, 24], [74, 45], [100, 45], [120, 24]]), body: around(4, [[0, 40], [45, 26]]), inner: around(4, [[0, 27], [45, 17]]), core: 6.5, glow: 0.2 },
  // Krone aus fünf Zacken
  GOLD: { back: around(5, [[0, 45], [16, 27], [56, 27]]), body: around(5, [[0, 34], [36, 30]]), inner: around(5, [[0, 22], [36, 20]], 36), core: 7.5, glow: 0.32 },
  // Turbine aus sechs Schaufeln
  PLATINUM: { body: around(6, [[0, 44], [22, 38], [24, 25]]), inner: around(6, [[12, 24], [30, 17]]), core: 8, glow: 0.45 },
  // Geschliffener Kristall
  DIAMOND: {
    back: around(2, [[0, 45], [58, 40], [122, 40]]),
    body: mirror([[0, 45], [48, 37], [90, 30], [132, 37], [180, 45]]),
    inner: around(6, [[0, 24]]),
    core: 8.5,
    glow: 0.55,
    extra: (c) => (
      <g stroke={c} strokeWidth={1.1} opacity={0.65} fill="none">
        {[0, 60, 120, 180, 240, 300].map((a) => {
          const s = Math.sin((a * Math.PI) / 180);
          const k = Math.cos((a * Math.PI) / 180);
          const far = a % 180 === 0 ? 44 : 34;
          return <path key={a} d={`M${50 + 24 * s} ${48 - 24 * k}L${50 + far * s} ${48 - far * k}`} />;
        })}
      </g>
    ),
  },
  // Aufsteigende Schwingen
  ASCENDANT: {
    back: mirror([[0, 20], [38, 47], [58, 47], [78, 34], [92, 43], [112, 38], [180, 20]]),
    body: mirror([[0, 45], [24, 29], [70, 27], [140, 28], [180, 42]]),
    inner: mirror([[0, 29], [48, 18], [132, 18], [180, 27]]),
    core: 9,
    glow: 0.7,
  },
  // Dunkler Stern mit gebrochenen Hörnern
  IMMORTAL: {
    back: around(8, [[0, 47], [9, 27], [36, 27]]),
    body: mirror([[0, 28], [20, 46], [38, 31], [68, 41], [92, 29], [128, 39], [152, 28], [180, 46]]),
    inner: around(8, [[0, 23], [22.5, 17]]),
    core: 10,
    glow: 0.9,
  },
};

const ARCS = ["M55.2 20.5 A30 30 0 0 1 78.2 60.3", "M73 69.3 A30 30 0 0 1 27 69.3", "M21.8 60.3 A30 30 0 0 1 44.8 20.5"];

/** `step`: 0 = IRON 1 … 24 = CORE. `alive`: CORE dreht sich und pulsiert (große Darstellung). */
export function RankIcon({ step, size = 48, locked, alive, pips = true }: { step: number; size?: number; locked?: boolean; alive?: boolean; pips?: boolean }) {
  const id = useId().replace(/[^\w-]/g, "");
  const name = rankOf(step);
  const [light, mid, dark] = RANK_COLORS[name];
  const division = divisionOf(step);
  const cls = ["dc-rankicon", locked && "is-locked", alive && "is-alive"].filter(Boolean).join(" ");
  const defs = (
    <defs>
      <linearGradient id={`${id}b`} x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" stopColor={light} />
        <stop offset="0.5" stopColor={mid} />
        <stop offset="1" stopColor={dark} />
      </linearGradient>
      <linearGradient id={`${id}i`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={dark} />
        <stop offset="1" stopColor="#08080a" />
      </linearGradient>
      <radialGradient id={`${id}g`}>
        <stop offset="0" stopColor={light} />
        <stop offset="0.35" stopColor={mid} stopOpacity="0.75" />
        <stop offset="1" stopColor={mid} stopOpacity="0" />
      </radialGradient>
    </defs>
  );

  if (name === "CORE") {
    return (
      <svg className={cls} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="CORE">
        {defs}
        <circle className="dc-rankicon__halo" cx="50" cy="50" r="49" fill={`url(#${id}g)`} opacity="0.55" />
        {/* Offene Korona: 24 Flammen, abwechselnd lang und kurz */}
        <g className="dc-rankicon__corona" fill={`url(#${id}b)`}>
          {Array.from({ length: 24 }, (_, i) => (
            <path key={i} transform={`rotate(${i * 15} 50 50)`} d={i % 6 === 0 ? "M47.6 14L50 0.5L52.4 14Z" : i % 2 ? "M48.8 14L50 8.5L51.2 14Z" : "M48.4 14L50 5L51.6 14Z"} />
          ))}
        </g>
        <circle cx="50" cy="50" r="34.5" fill="none" stroke={light} strokeWidth="0.8" opacity="0.7" />
        <g className="dc-rankicon__arcs" fill="none" stroke={`url(#${id}b)`} strokeWidth="8" strokeLinecap="round">
          {ARCS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g className="dc-rankicon__orbit" fill="none" stroke={light} strokeWidth="1.1" opacity="0.85">
          <ellipse cx="50" cy="50" rx="23" ry="8" transform="rotate(-28 50 50)" />
          <ellipse cx="50" cy="50" rx="23" ry="8" transform="rotate(32 50 50)" />
        </g>
        <circle cx="50" cy="50" r="21" fill={`url(#${id}g)`} />
        <circle className="dc-rankicon__core" cx="50" cy="50" r="11.5" fill="#fffaf0" />
      </svg>
    );
  }

  const s = SHAPES[name];
  return (
    <svg className={cls} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={rankLabel(step)}>
      {defs}
      {s.back && <path d={s.back} fill={dark} stroke={mid} strokeWidth="1.6" strokeLinejoin="round" />}
      <path d={s.body} fill={`url(#${id}b)`} stroke={light} strokeOpacity="0.55" strokeWidth="1.2" strokeLinejoin="round" />
      <path d={s.inner} fill={`url(#${id}i)`} stroke={dark} strokeWidth="1.4" strokeLinejoin="round" />
      {s.extra?.(light)}
      {s.glow > 0 && <circle cx="50" cy="48" r={s.core * 2.5} fill={`url(#${id}g)`} opacity={s.glow} />}
      <circle cx="50" cy="48" r={s.core} fill={s.glow > 0.4 ? "#fff" : light} />
      {pips &&
        [1, 2, 3].map((n) => {
          const on = n <= division!;
          return <path key={n} transform={`translate(${50 + (n - 2) * 11} 95)`} d="M0 -4.4L4.4 0L0 4.4L-4.4 0Z" fill={on ? light : "#17181b"} stroke={on ? dark : mid} strokeWidth="0.9" strokeOpacity={on ? 1 : 0.6} />;
        })}
    </svg>
  );
}
