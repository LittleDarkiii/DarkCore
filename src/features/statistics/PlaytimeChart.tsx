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
import { BreakdownDialog, type BreakdownRange } from "./BreakdownDialog";
import { rangeOf, type Range } from "./range";
import { t } from "../../lib/i18n";

const RANGES: { id: Range; label: string }[] = [
  { id: "daily", label: t("30 Tage") },
  { id: "weekly", label: t("12 Wochen") },
  { id: "monthly", label: t("12 Monate") },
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
      return { label: `KW ${kw}`, title: t("KW {kw} · ab {start}", { kw, start: formatDayLabel(b.start) }), value: b.secs, current };
    }
    return { label: formatMonthShort(b.start), title: formatMonthLabel(b.start), value: b.secs, current };
  });
}

/** `details` = Klick auf eine Säule zeigt die Spiele dieses Zeitraums (nur in der Gesamt-Statistik). */
export function PlaytimeChart({ stats, height = 220, details = false }: { stats: Stats; height?: number; details?: boolean }) {
  const [range, setRange] = useState<Range>("daily");
  const [selected, setSelected] = useState<BreakdownRange | null>(null);
  const select = (i: number) => {
    const bucket = stats[range][i];
    if (bucket) setSelected({ ...rangeOf(range, bucket.start), singleDay: range === "daily" });
  };
  return (
    <div className="dc-playchart">
      <div className="dc-segmented" role="tablist" aria-label={t("Zeitraum")}>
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
        ariaLabel={t("Spielzeit")}
        data={toBars(stats, range)}
        height={height}
        format={formatPlaytime}
        formatAxis={formatHoursShort}
        labelEvery={range === "daily" ? 3 : 1}
        onSelect={details ? select : undefined}
      />
      {details && <p className="dc-playchart__hint">{t("Klicke auf eine Säule, um zu sehen, was du wie lange gespielt hast.")}</p>}
      {details && <BreakdownDialog range={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
