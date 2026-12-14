// Spielzeit-Erfassung pro Spiel: Programme erkennen, die über Steam laufen, aber keine Spiele sind
// (z. B. Wallpaper Engine). Sie verfälschen sonst die Statistik, weil sie den ganzen Tag laufen.
// DARKCORE schaltet nichts von selbst ab – es weist nur darauf hin.
import type { Game, GameTotal } from "../../lib/types";

/** Bekannte Steam-Programme, die keine Spiele sind (Steam-App-ID → Name). */
export const KNOWN_NON_GAMES: Record<string, string> = {
  "431960": "Wallpaper Engine",
  "993090": "Lossless Scaling",
  "250820": "SteamVR",
  "1905180": "OBS Studio",
  "629520": "Soundpad",
};

/** Namensbestandteile typischer Hilfsprogramme (klein geschrieben). */
const NON_GAME_WORDS = ["wallpaper engine", "lossless scaling", "steamvr", "obs studio", "soundpad", "mousex", "mouse x"];

/** Ab dieser durchschnittlichen Sitzungslänge (und genug Gesamtzeit) ist ein „Spiel“ verdächtig. */
const LONG_AVG_SECS = 6 * 3600;
const MIN_TOTAL_SECS = 24 * 3600;

export type SuspectReason = "known" | "long";

/** Ist dieses „Spiel“ vermutlich ein Programm? Gibt den Grund zurück, sonst null. */
export function suspectReason(game: Pick<Game, "name" | "source" | "externalId" | "track">, total?: Pick<GameTotal, "secs" | "sessions">): SuspectReason | null {
  if (!game.track) return null;
  const name = game.name.toLowerCase();
  if ((game.source === "steam" && game.externalId && game.externalId in KNOWN_NON_GAMES) || NON_GAME_WORDS.some((w) => name.includes(w))) {
    return "known";
  }
  if (total && total.sessions > 0 && total.secs >= MIN_TOTAL_SECS && total.secs / total.sessions >= LONG_AVG_SECS) return "long";
  return null;
}

export const NOT_SUSPICIOUS_SETTING = "tracking.notSuspicious";

/** IDs der Spiele, bei denen du „ist ein Spiel“ bestätigt hast. */
export function parseConfirmed(raw: string | undefined): number[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x)) : [];
  } catch {
    return [];
  }
}
