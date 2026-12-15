// Nur für die Entwicklung (Browser-Vorschau „?recap-demo“): Wochenrückblick mit Beispieldaten.
import type { WeekRecap } from "../../../lib/types";
import { renderRecap } from "./recapCanvas";
import { RecapPlayer } from "./WeeklyRecap";

export const DEMO: WeekRecap = {
  from: "2026-12-07",
  to: "2026-12-13",
  week: 50,
  year: 2026,
  prevTotalSecs: 9 * 3600,
  firstWeek: "2026-11-02",
  game: { gameId: 1, name: "Elden Ring", coverFile: null, musicSecs: 3 * 3600 + 1200, playSecs: 11 * 3600 },
  players: [
    { name: "Spotifast", secs: 8 * 3600 },
    { name: "YouTube Music", secs: 3 * 3600 },
    { name: "Spotify", secs: 3600 },
  ],
  stats: {
    from: "2026-12-07",
    to: "2026-12-13",
    totalSecs: 12 * 3600 + 25 * 60,
    plays: 214,
    uniqueTracks: 131,
    topTracks: [
      { title: "PROTOTYPE", artist: "Bring Me The Horizon", album: "PROTOTYPE", plays: 14, secs: 3100, art: null },
      { title: "Emergence", artist: "Sleep Token", album: "Even In Arcadia", plays: 11, secs: 4200, art: null },
      { title: "Kingslayer", artist: "Bring Me The Horizon", album: "POST HUMAN: SURVIVAL HORROR", plays: 9, secs: 1900, art: null },
      { title: "The Summoning", artist: "Sleep Token", album: "Take Me Back To Eden", plays: 8, secs: 2600, art: null },
      { title: "Cold Blood", artist: "Polaris", album: "Fatalism", plays: 7, secs: 1500, art: null },
    ],
    topArtists: [
      { artist: "Bring Me The Horizon", plays: 41, secs: 9600 },
      { artist: "Sleep Token", plays: 33, secs: 9100 },
      { artist: "Polaris", plays: 18, secs: 4100 },
      { artist: "Architects", plays: 12, secs: 2800 },
      { artist: "Spiritbox", plays: 10, secs: 2300 },
    ],
    topAlbums: [{ album: "Even In Arcadia", artist: "Sleep Token", plays: 20, secs: 6000, art: null }],
    daily: [
      { start: "2026-12-07", secs: 3600 },
      { start: "2026-12-10", secs: 4 * 3600 },
    ],
    monthly: [],
    hours: [],
  },
};

export function RecapDemo() {
  return <RecapPlayer initial={DEMO} onClose={() => undefined} />;
}

/** Für die Prüfung im Browser: Export-Bild als Daten-URL */
export async function demoImage(kind: Parameters<typeof renderRecap>[1]): Promise<string> {
  const blob = await renderRecap(DEMO, kind, {});
  return URL.createObjectURL(blob);
}
