import { Link } from "react-router-dom";
import { Timer } from "lucide-react";
import { BarChart } from "../../../components/charts";
import { EmptyState } from "../../../components/ui";
import { formatDayLabel, formatHoursShort, formatPlaytime, parseDay } from "../../../lib/format";
import { useStats } from "../../../lib/hooks/useStats";
import type { WidgetProps } from "./registry";
import { LOCALE, t } from "../../../lib/i18n";

const weekdayShort = new Intl.DateTimeFormat(LOCALE, { weekday: "narrow" });

/** Gesamtspielzeit + diese Woche + Mini-Verlauf der letzten 7 Tage. */
export function PlaytimeWidget({ options }: WidgetProps) {
  const days = Number(options.days) || 7;
  const { stats } = useStats();
  if (!stats) return null;

  if (stats.sessionCount === 0) {
    return (
      <EmptyState
        compact
        icon={<Timer />}
        title={t("Noch keine Spielzeit")}
        text={t("Starte ein Spiel – DARKCORE erfasst die Zeit automatisch.")}
      />
    );
  }

  const last7 = stats.daily.slice(-days).map((b, i, arr) => ({
    label: weekdayShort.format(parseDay(b.start)),
    title: formatDayLabel(b.start),
    value: b.secs,
    current: i === arr.length - 1,
  }));

  return (
    <Link to="/statistics" className="dc-playwidget" title={t("Zu den Statistiken")}>
      <div className="dc-playwidget__total">
        <span className="dc-playwidget__value">{formatPlaytime(stats.totalSecs)}</span>
        <span className="dc-playwidget__sub">{t("Diese Woche: {weekSecs}", { weekSecs: formatPlaytime(stats.weekSecs) })}</span>
      </div>
      {options.chart !== "0" && (
        <BarChart ariaLabel={t("Spielzeit der letzten {days} Tage", { days })} data={last7} height={92} format={formatPlaytime} formatAxis={formatHoursShort} />
      )}
    </Link>
  );
}
