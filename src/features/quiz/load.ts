// Daten für die persönlichen Quiz laden. Fehlt etwas, gibt es einfach weniger Fragen.
import { api, isTauri } from "../../lib/api";
import type { Game } from "../../lib/types";
import type { Question } from "./engine";
import { gamingQuestions, musicQuestions } from "./personal";

/** Mehr Künstlerbilder sucht das Backend nicht auf einmal */
const MAX_ARTISTS = 12;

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
    // Die Statistik liefert je Zeitraum die Top 10. Die letzten sechs Monate einzeln bringen deutlich mehr verschiedene Songs.
    const months = Array.from({ length: 6 }, (_, i) => [day(new Date(now.getFullYear(), now.getMonth() - i - 1, 1)), day(new Date(now.getFullYear(), now.getMonth() - i, 0))] as const);
    const earlier = Promise.all(months.map(([from, to]) => api.musicStats(from, to).catch(() => null)));
    const [all, month, week] = await Promise.all([
      api.musicStats("2020-01-01", day(now)),
      api.musicStats(day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), day(now)).catch(() => null),
      api.musicStats(...lastWeek(now)).catch(() => null),
    ]);
    // Dieselben Künstler wie auf der Musikseite, gleiche Regeln: Zwischenspeicher, Deezer nur wenn eingeschaltet
    const names = [...new Set([all, month, week].flatMap((s) => s?.topArtists.map((a) => a.artist) ?? []))].slice(0, MAX_ARTISTS);
    const images = await api.musicArtistImages(names).catch(() => []);
    return musicQuestions({ all, month, week, earlier: (await earlier).filter((s) => s !== null), images: Object.fromEntries(images.map((x) => [x.artist, x.image])) });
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
