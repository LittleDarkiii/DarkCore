// Daten für die persönlichen Quiz laden. Fehlt etwas, gibt es einfach weniger Fragen.
import { api, isTauri } from "../../lib/api";
import type { Game } from "../../lib/types";
import type { Question } from "./engine";
import { gamingQuestions, musicQuestions } from "./personal";

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Letzte abgeschlossene Woche (Montag bis Sonntag) */
export function lastWeek(now: Date): [string, string] {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 7);
  return [day(monday), day(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6))];
}

export async function loadMusic(): Promise<Question[]> {
  if (!isTauri()) return [];
  try {
    const now = new Date();
    const [all, week] = await Promise.all([api.musicStats("2020-01-01", day(now)), api.musicStats(...lastWeek(now)).catch(() => null)]);
    return musicQuestions(all, week);
  } catch {
    return [];
  }
}

export async function loadGaming(games: Game[]): Promise<Question[]> {
  if (!isTauri()) return [];
  const [stats, sessions, achievements] = await Promise.all([
    api.getStats().catch(() => null),
    api.listSessions(undefined, 200).catch(() => []),
    api.listAchievements().catch(() => []),
  ]);
  return gamingQuestions({ stats, games, sessions, achievements });
}
