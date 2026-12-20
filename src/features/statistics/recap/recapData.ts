// Spiele-Wochenrückblick: reine Hilfsfunktionen (ohne React, testbar).
import { LOCALE, t } from "../../../lib/i18n";
import { parseDay } from "../../../lib/format";
import type { GameRecap } from "../../../lib/types";

export const GAME_RECAP_SEEN = "games.recapSeen";

export type GameSlide = "intro" | "top" | "highlights" | "goals" | "achievements" | "outro";

/** Folien je nach vorhandenen Daten. „Ziele & Backlog“ nur mit Wochenziel oder durchgespielten Spielen. */
export function gameSlides(r: GameRecap, weeklyGoalSecs: number): GameSlide[] {
  const out: GameSlide[] = ["intro"];
  if (r.topGames.length) out.push("top");
  if (r.longest) out.push("highlights");
  if (weeklyGoalSecs > 0 || r.completed.length) out.push("goals");
  if (r.achievements.length) out.push("achievements");
  out.push("outro");
  return out;
}

export function gameChangeText(now: number, before: number): string {
  if (before <= 0) return now > 0 ? t("Deine erste Woche mit Spielzeit in DARKCORE") : "";
  const p = Math.round(((now - before) / before) * 100);
  if (p === 0) return t("Genau so viel wie letzte Woche");
  return p > 0 ? t("{p} % mehr als letzte Woche", { p }) : t("{p} % weniger als letzte Woche", { p: -p });
}

const weekdayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: "long" });
const shortFmt = new Intl.DateTimeFormat(LOCALE, { weekday: "short" });

/** Stärkster Tag der Woche (Name und Sekunden). */
export function bestGameDay(r: GameRecap): { day: string; secs: number } | null {
  let best = -1;
  r.daily.forEach((s, i) => {
    if (s > 0 && (best < 0 || s > r.daily[best]!)) best = i;
  });
  if (best < 0) return null;
  const d = parseDay(r.from);
  d.setDate(d.getDate() + best);
  return { day: weekdayFmt.format(d), secs: r.daily[best]! };
}

/** Kurze Wochentagsnamen ab Montag (für das Säulendiagramm). */
export function weekdayLabels(r: GameRecap): string[] {
  const d = parseDay(r.from);
  return r.daily.map((_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    return shortFmt.format(x);
  });
}

export function gameFileName(r: GameRecap, part?: string, index?: number): string {
  const base = `DARKCORE-Spiele-${r.year}-KW${String(r.week).padStart(2, "0")}`;
  return part ? `${base}-${index ?? 0}-${part}.png` : `${base}.png`;
}
