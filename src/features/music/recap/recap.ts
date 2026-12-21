// Wochenrückblick (Musik): reine Hilfsfunktionen – Texte, Vergleich, Folien. Ohne React, damit testbar.
import { formatPlaytime, parseDay } from "../../../lib/format";
import { LOCALE, t } from "../../../lib/i18n";
import type { WeekRecap } from "../../../lib/types";

export const RECAP_SEEN_SETTING = "music.recapSeen";

export type SlideId = "intro" | "songs" | "artists" | "game" | "achievements" | "outro";

/** Folien in Reihenfolge. „Spiel der Woche“ nur, wenn beim Zocken Musik lief. */
export function slidesFor(r: WeekRecap): SlideId[] {
  const out: SlideId[] = ["intro"];
  if (r.stats.topTracks.length) out.push("songs");
  if (r.stats.topArtists.length) out.push("artists");
  if (r.game) out.push("game");
  if (r.achievements?.length) out.push("achievements");
  out.push("outro");
  return out;
}

const dayMonth = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
const weekday = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });

/** „7.–13. Dez.“ bzw. „28. Dez. – 3. Jan.“ */
export function weekRange(from: string, to: string): string {
  const a = parseDay(from);
  const b = parseDay(to);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}.–${dayMonth.format(b)}`;
  return `${dayMonth.format(a)} – ${dayMonth.format(b)}`;
}

/** Veränderung zur Vorwoche in Prozent (gerundet); null, wenn die Vorwoche leer war. */
export function changePercent(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

export function changeText(now: number, before: number): string {
  const p = changePercent(now, before);
  if (p === null) return before <= 0 && now > 0 ? t("Deine erste Woche mit Musik in DARKCORE") : "";
  if (p === 0) return t("Genau so viel wie letzte Woche");
  return p > 0 ? t("{p} % mehr als letzte Woche", { p }) : t("{p} % weniger als letzte Woche", { p: -p });
}

/** Tag mit der meisten Musik, als Wochentag. */
export function bestDay(r: WeekRecap): { day: string; secs: number } | null {
  const best = r.stats.daily.reduce<{ start: string; secs: number } | null>((m, d) => (d.secs > (m?.secs ?? 0) ? d : m), null);
  return best ? { day: weekday.format(parseDay(best.start)), secs: best.secs } : null;
}

/** Anteile der Player in Prozent (Summe 100, gerundet). */
export function playerShares(r: WeekRecap): { name: string; percent: number }[] {
  const total = r.players.reduce((s, p) => s + p.secs, 0);
  if (!total) return [];
  return r.players.map((p) => ({ name: p.name, percent: Math.round((p.secs / total) * 100) }));
}

/** Dateiname für den Export, z. B. „DARKCORE-Musik-2026-KW50-2-songs.png“. */
export function fileName(r: WeekRecap, part?: string, index?: number): string {
  const base = `DARKCORE-Musik-${r.year}-KW${String(r.week).padStart(2, "0")}`;
  return part ? `${base}-${index ?? 0}-${part}.png` : `${base}.png`;
}

/** Montag der Woche davor/danach (YYYY-MM-DD). */
export function shiftWeek(from: string, weeks: number): string {
  const d = parseDay(from);
  d.setDate(d.getDate() + weeks * 7);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const recapTime = (secs: number) => formatPlaytime(secs);
