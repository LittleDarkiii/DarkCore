import { describe, expect, it } from "vitest";
import type { WeekRecap } from "../../../lib/types";
import { bestDay, changePercent, changeText, fileName, playerShares, shiftWeek, slidesFor, weekRange } from "./recap";

const recap = (patch: Partial<WeekRecap> = {}): WeekRecap =>
  ({
    from: "2026-12-07",
    to: "2026-12-13",
    week: 50,
    year: 2026,
    prevTotalSecs: 3600,
    game: null,
    players: [],
    firstWeek: "2026-11-30",
    achievements: [],
    stats: {
      from: "2026-12-07",
      to: "2026-12-13",
      totalSecs: 7200,
      plays: 30,
      uniqueTracks: 20,
      topTracks: [{ title: "A", artist: "X", album: "", plays: 5, secs: 900, art: null }],
      topArtists: [{ artist: "X", plays: 5, secs: 900 }],
      topAlbums: [],
      daily: [
        { start: "2026-12-07", secs: 100 },
        { start: "2026-12-09", secs: 4000 },
        { start: "2026-12-10", secs: 3100 },
      ],
      monthly: [],
      hours: [],
    },
    ...patch,
  }) as WeekRecap;

describe("Musik-Wochenrückblick", () => {
  it("wählt die Folien nach vorhandenen Daten", () => {
    expect(slidesFor(recap())).toEqual(["intro", "songs", "artists", "outro"]);
    expect(slidesFor(recap({ game: { gameId: 1, name: "G", coverFile: null, musicSecs: 60, playSecs: 120 } }))).toContain("game");
    expect(slidesFor(recap({ achievements: [{ id: "artist-10", name: "Fan", tier: "bronze", category: "artist" }] }))).toContain("achievements");
  });

  it("vergleicht mit der Vorwoche", () => {
    expect(changePercent(7200, 3600)).toBe(100);
    expect(changePercent(1800, 3600)).toBe(-50);
    expect(changePercent(100, 0)).toBeNull();
    expect(changeText(1800, 3600)).toContain("50");
    expect(changeText(100, 0)).not.toBe("");
  });

  it("findet den besten Tag und Player-Anteile", () => {
    expect(bestDay(recap())?.secs).toBe(4000);
    expect(playerShares(recap({ players: [{ name: "Spotify", secs: 300 }, { name: "YouTube Music", secs: 100 }] }))).toEqual([
      { name: "Spotify", percent: 75 },
      { name: "YouTube Music", percent: 25 },
    ]);
  });

  it("baut Dateinamen und blättert Wochen", () => {
    expect(fileName(recap())).toBe("DARKCORE-Musik-2026-KW50.png");
    expect(fileName(recap({ week: 3 }), "songs", 2)).toBe("DARKCORE-Musik-2026-KW03-2-songs.png");
    expect(shiftWeek("2026-12-07", -1)).toBe("2026-11-30");
    expect(shiftWeek("2026-12-28", 1)).toBe("2027-01-04");
    expect(weekRange("2026-12-07", "2026-12-13")).toMatch(/^7\.–13\./);
  });
});
