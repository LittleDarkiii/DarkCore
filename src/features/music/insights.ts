// Musik: Auswertungen für die Anzeige (Vergleich, Lieblingszeit, Live-Position, Verlauf, Cover-Farbe) – testbar.
import type { BarDatum } from "../../components/charts";
import { formatDayLabel, formatMonthLabel, formatMonthShort, parseDay } from "../../lib/format";
import type { MusicStats, NowPlaying, RecentPlay } from "../../lib/types";
import { dayKey } from "../statistics/range";
import type { MusicRange } from "./range";
import { t } from "../../lib/i18n";

/** Gleich langer Zeitraum davor (bis zum selben Tag), für „+18 % zur Vorwoche“. `all` hat keinen. */
export function previousRange(range: MusicRange, now = new Date()): { from: string; to: string; label: string } | null {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "today") {
    d.setDate(d.getDate() - 1);
    return { from: dayKey(d), to: dayKey(d), label: t("gestern") };
  }
  if (range === "week") {
    const end = new Date(d);
    end.setDate(end.getDate() - 7);
    const start = new Date(end);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return { from: dayKey(start), to: dayKey(end), label: t("Vorwoche") };
  }
  if (range === "month") {
    const start = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const last = new Date(d.getFullYear(), d.getMonth(), 0).getDate();
    const end = new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), last));
    return { from: dayKey(start), to: dayKey(end), label: t("Vormonat") };
  }
  if (range === "year") {
    const start = new Date(d.getFullYear() - 1, 0, 1);
    const end = new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
    // 29. Februar → 28. Februar
    if (end.getMonth() !== d.getMonth()) end.setDate(0);
    return { from: dayKey(start), to: dayKey(end), label: t("Vorjahr") };
  }
  return null;
}

/** Veränderung in Prozent (gerundet). Ohne Vergleichswert: null. */
export function change(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export const WEEKDAYS = [t("Mo"), t("Di"), t("Mi"), t("Do"), t("Fr"), t("Sa"), t("So")];
const WEEKDAYS_LONG = [t("Montag"), t("Dienstag"), t("Mittwoch"), t("Donnerstag"), t("Freitag"), t("Samstag"), t("Sonntag")];

/** Wann hörst du am meisten? Stunde und Wochentag mit der meisten Hörzeit. */
export function favoriteTimes(hours: number[][]): { hour: number; day: number; text: string } | null {
  const byHour = Array.from({ length: 24 }, (_, h) => hours.reduce((s, row) => s + (row[h] ?? 0), 0));
  const byDay = hours.map((row) => row.reduce((s, v) => s + v, 0));
  const hour = byHour.indexOf(Math.max(...byHour));
  const day = byDay.indexOf(Math.max(...byDay));
  if (byHour[hour] <= 0) return null;
  return { hour, day, text: t("Am meisten hörst du {daypart} zwischen {from} und {to} Uhr, am liebsten {weekday}s.", { daypart: daypart(hour), from: hour, to: hour + 1, weekday: WEEKDAYS_LONG[day]! }) };
}

export function daypart(hour: number): string {
  if (hour < 5) return t("nachts");
  if (hour < 11) return t("morgens");
  if (hour < 14) return t("mittags");
  if (hour < 18) return t("nachmittags");
  if (hour < 22) return t("abends");
  return t("nachts");
}

/** Aktuelle Position: gemessene Position + Zeit seit der Messung (nur beim Abspielen, nie über das Songende). */
export function livePosition(now: Pick<NowPlaying, "positionSecs" | "durationSecs" | "playing" | "sampledAt">, nowMs = Date.now()): number | null {
  if (now.positionSecs == null) return null;
  if (!now.playing) return now.positionSecs;
  const at = Date.parse(now.sampledAt);
  const elapsed = Number.isFinite(at) ? Math.min(Math.max(0, (nowMs - at) / 1000), 60) : 0;
  const p = now.positionSecs + elapsed;
  return now.durationSecs ? Math.min(p, now.durationSecs) : p;
}

/** Verlauf nach lokalen Tagen gruppieren (Reihenfolge bleibt: neueste zuerst). */
export function groupByDay(plays: RecentPlay[]): { day: string; plays: RecentPlay[] }[] {
  const out: { day: string; plays: RecentPlay[] }[] = [];
  for (const p of plays) {
    const day = dayKey(new Date(p.startedAt));
    const last = out[out.length - 1];
    if (last?.day === day) last.plays.push(p);
    else out.push({ day, plays: [p] });
  }
  return out;
}

/** Akzentfarbe aus Bildpunkten (RGBA): kräftige Pixel zählen stärker; zu dunkle Farben werden aufgehellt. */
export function accentFromPixels(data: ArrayLike<number>): string | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let w = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const [pr, pg, pb] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (max < 40) continue; // fast schwarz
    const weight = 0.15 + sat * sat * 4;
    r += pr * weight;
    g += pg * weight;
    b += pb * weight;
    w += weight;
  }
  if (w === 0) return null;
  let [cr, cg, cb] = [r / w, g / w, b / w];
  // Auf dunklem Hintergrund sichtbar halten: hellsten Kanal auf mindestens 170 anheben
  const max = Math.max(cr, cg, cb);
  if (max < 170 && max > 0) {
    const f = 170 / max;
    [cr, cg, cb] = [cr * f, cg * f, cb * f];
  }
  const hex = (v: number) => Math.round(Math.min(255, v)).toString(16).padStart(2, "0");
  return `#${hex(cr)}${hex(cg)}${hex(cb)}`;
}

/** Säulen für „Hörzeit pro …“ – je Zeitraum immer dieselbe Form:
 *  Heute → 24 Stunden, Woche → Mo–So, Monat → alle Tage (Wochentag), Jahr → Jan–Dez, Insgesamt → Monate. */
export function listenBars(
  range: MusicRange,
  stats: Pick<MusicStats, "from" | "daily" | "monthly" | "hours">,
  now = new Date(),
): { title: string; data: BarDatum[]; labelEvery: number } {
  const today = dayKey(now);
  const perDay = new Map(stats.daily.map((d) => [d.start, d.secs]));
  const perMonth = new Map(stats.monthly.map((m) => [m.start, m.secs]));
  const start = parseDay(stats.from);
  const days = (count: number) =>
    Array.from({ length: count }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = dayKey(d);
      const wd = WEEKDAYS[(d.getDay() + 6) % 7]!;
      return { label: wd, shortLabel: wd[0], title: formatDayLabel(key), value: perDay.get(key) ?? 0, current: key === today };
    });
  const monthKey = (y: number, m: number) => dayKey(new Date(y, m, 1));
  const thisMonth = monthKey(now.getFullYear(), now.getMonth());

  if (range === "today") {
    const data = Array.from({ length: 24 }, (_, h) => ({
      label: String(h),
      title: t("{h}–{value} Uhr", { h, value: h + 1 }),
      value: stats.hours.reduce((sum, row) => sum + (row[h] ?? 0), 0),
      current: h === now.getHours(),
    }));
    return { title: t("Hörzeit pro Stunde"), data, labelEvery: 3 };
  }
  if (range === "week") return { title: t("Hörzeit pro Tag"), data: days(7), labelEvery: 1 };
  if (range === "month") {
    const length = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    return { title: t("Hörzeit pro Tag"), data: days(length), labelEvery: 1 };
  }
  if (range === "year") {
    const data = Array.from({ length: 12 }, (_, m) => {
      const key = monthKey(start.getFullYear(), m);
      return { label: formatMonthShort(key).replace(".", ""), title: formatMonthLabel(key), value: perMonth.get(key) ?? 0, current: key === thisMonth };
    });
    return { title: t("Hörzeit pro Monat"), data, labelEvery: 1 };
  }
  const long = stats.monthly.length > 12;
  const data = stats.monthly.map((m) => {
    const d = parseDay(m.start);
    const short = formatMonthShort(m.start).replace(".", "");
    return {
      label: long ? `${short} ${String(d.getFullYear()).slice(2)}` : short,
      title: formatMonthLabel(m.start),
      value: m.secs,
      current: m.start === thisMonth,
    };
  });
  return { title: t("Hörzeit pro Monat"), data, labelEvery: Math.max(1, Math.ceil(data.length / 12)) };
}
