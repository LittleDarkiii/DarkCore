// Musik: Wann hörst du? Hörzeit nach Wochentag × Stunde (eine Farbe, hell → kräftig).
import { useState } from "react";
import { formatPlaytime } from "../../lib/format";
import { favoriteTimes, WEEKDAYS } from "./insights";
import { t } from "../../lib/i18n";

export function MusicHeatmap({ hours }: { hours: number[][] }) {
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  const max = Math.max(1, ...hours.flat());
  const fav = favoriteTimes(hours);
  const shown = hover ? hours[hover.d]?.[hover.h] ?? 0 : null;

  return (
    <div className="dc-heat">
      <p className="dc-heat__readout" aria-live="polite">
        {hover
          ? t("{WEEKDAYS}, {h}–{value} Uhr: {value2}", { WEEKDAYS: WEEKDAYS[hover.d], h: hover.h, value: hover.h + 1, value2: shown ? formatPlaytime(shown) : "nichts gehört" })
          : (fav?.text ?? t("Noch zu wenig gehört."))}
      </p>
      <div className="dc-heat__grid" role="table" aria-label={t("Hörzeit nach Wochentag und Uhrzeit")} onMouseLeave={() => setHover(null)}>
        {hours.map((row, d) => (
          <div key={d} className="dc-heat__row" role="row">
            <span className="dc-heat__day" role="rowheader">
              {WEEKDAYS[d]}
            </span>
            {row.map((v, h) => (
              <span
                key={h}
                role="cell"
                aria-label={t("{WEEKDAYS} {h} Uhr: {value}", { WEEKDAYS: WEEKDAYS[d], h, value: v ? formatPlaytime(v) : "nichts" })}
                className={`dc-heat__cell${v ? "" : " is-empty"}${hover?.d === d && hover.h === h ? " is-hover" : ""}`}
                style={v ? { ["--a" as string]: String(0.18 + 0.82 * Math.sqrt(v / max)) } : undefined}
                onMouseEnter={() => setHover({ d, h })}
              />
            ))}
          </div>
        ))}
        <div className="dc-heat__row is-axis" aria-hidden>
          <span className="dc-heat__day" />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="dc-heat__hour">
              {h % 3 === 0 ? h : ""}
            </span>
          ))}
        </div>
      </div>
      <div className="dc-heat__legend" aria-hidden>
        <span>weniger</span>
        <i />
        <span>mehr</span>
      </div>
    </div>
  );
}
