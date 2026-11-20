// Spielzeit-Diagramm mit Umschalter Täglich / Wöchentlich / Monatlich.
import { useState } from "react";
import { BarChart, type BarDatum } from "../../components/charts";
import {
  formatDayLabel,
  formatHoursShort,
  formatMonthLabel,
  formatMonthShort,
  formatPlaytime,
  isoWeek,
  parseDay,
} from "../../lib/format";
import type { Stats } from "../../lib/types";

type Range = "daily" | "weekly" | "monthly";

const RANGES: { id: Range; label: string }[] = [
  { id: "daily", label: "30 Tage" },
  { id: "weekly", label: "12 Wochen" },
  { id: "monthly", label: "12 Monate" },
];

function toBars(stats: Stats, range: Range): BarDatum[] {
  const buckets = stats[range];
  return buckets.map((b, i) => {
    const current = i === buckets.length - 1;
    if (range === "daily") {
      return { label: String(parseDay(b.start).getDate()), title: formatDayLabel(b.start), value: b.secs, current };
    }
    if (range === "weekly") {
      const kw = isoWeek(b.start);
      return { label: `KW ${kw}`, title: `KW ${kw} · ab ${formatDayLabel(b.start)}`, value: b.secs, current };
    }
    return { label: formatMonthShort(b.start), title: formatMonthLabel(b.start), value: b.secs, current };
  });
}

export function PlaytimeChart({ stats, height = 220 }: { stats: Stats; height?: number }) {
  const [range, setRange] = useState<Range>("daily");
  return (
    <div className="dc-playchart">
      <div className="dc-segmented" role="tablist" aria-label="Zeitraum">
        {RANGES.map((r) => (
          <button
            key={r.id}
            role="tab"
            aria-selected={range === r.id}
            className={range === r.id ? "is-active" : undefined}
            onClick={() => setRange(r.id)}
          >
            {r.label}
          </button>
        ))}
      </div>
      <BarChart
        ariaLabel="Spielzeit"
        data={toBars(stats, range)}
        height={height}
        format={formatPlaytime}
        formatAxis={formatHoursShort}
        labelEvery={range === "daily" ? 3 : 1}
      />
    </div>
  );
}
