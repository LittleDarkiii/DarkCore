// Statistik-Hilfen ohne Oberfläche (testbar): Zeiträume der Säulen und Verlauf nach Tagen gruppieren.
import { formatDayLabel, formatMonthLabel, isoWeek, parseDay } from "../../lib/format";
import type { PlaySession } from "../../lib/types";
import { LOCALE, t } from "../../lib/i18n";

export type Range = "daily" | "weekly" | "monthly";

const pad = (n: number) => String(n).padStart(2, "0");
/** Datum als JJJJ-MM-TT (lokale Zeit) */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const longDay = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Zeitraum einer Säule: Tag, Woche (Mo–So) oder Monat – `to` einschließlich. */
export function rangeOf(range: Range, start: string): { from: string; to: string; title: string } {
  const d = parseDay(start);
  if (range === "daily") return { from: start, to: start, title: longDay.format(d) };
  if (range === "weekly") {
    const end = new Date(d);
    end.setDate(end.getDate() + 6);
    return { from: start, to: dayKey(end), title: t("KW {start} · {start2} – {end}", { start: isoWeek(start), start2: formatDayLabel(start), end: formatDayLabel(dayKey(end)) }) };
  }
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { from: start, to: dayKey(end), title: formatMonthLabel(start) };
}

export interface DayGroup {
  day: string;
  label: string;
  totalSecs: number;
  sessions: PlaySession[];
}

/** Sitzungen (neueste zuerst) nach Starttag gruppieren – „Heute“, „Gestern“, sonst Wochentag und Datum. */
export function groupByDay(sessions: PlaySession[], now = new Date()): DayGroup[] {
  const today = dayKey(now);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  const yesterday = dayKey(y);
  const groups: DayGroup[] = [];
  for (const s of sessions) {
    const day = dayKey(new Date(s.startedAt));
    let g = groups[groups.length - 1];
    if (!g || g.day !== day) {
      const label = day === today ? "Heute" : day === yesterday ? "Gestern" : longDay.format(parseDay(day));
      g = { day, label, totalSecs: 0, sessions: [] };
      groups.push(g);
    }
    g.sessions.push(s);
    g.totalSecs += s.durationSecs;
  }
  return groups;
}

const clock = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" });

/** „18:02 – 20:15“ (Ende = Start + Dauer) */
export function timeSpan(startedAt: string, durationSecs: number): string {
  const start = new Date(startedAt);
  const end = new Date(start.getTime() + durationSecs * 1000);
  return `${clock.format(start)} – ${clock.format(end)}`;
}
