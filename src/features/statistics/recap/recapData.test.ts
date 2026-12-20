import { describe, expect, it } from "vitest";
import type { GameRecap } from "../../../lib/types";
import { bestGameDay, gameChangeText, gameFileName, gameSlides, weekdayLabels } from "./recapData";

const recap = (patch: Partial<GameRecap> = {}): GameRecap => ({
  from: "2026-12-07",
  to: "2026-12-13",
  week: 50,
  year: 2026,
  totalSecs: 7200,
  prevTotalSecs: 3600,
  sessions: 4,
  daysPlayed: 3,
  daily: [3600, 0, 1800, 0, 0, 1800, 0],
  topGames: [{ gameId: 1, secs: 7200, sessions: 4, topVariant: null }],
  longest: { gameId: 1, secs: 3600, startedAt: "2026-12-07T18:00:00Z" },
  completed: [],
  achievements: [],
  firstWeek: "2026-11-30",
  ...patch,
});

describe("Spiele-Wochenrückblick", () => {
  it("wählt Folien nach Daten", () => {
    expect(gameSlides(recap(), 0)).toEqual(["intro", "top", "highlights", "outro"]);
    expect(gameSlides(recap(), 36000)).toContain("goals");
    expect(gameSlides(recap({ completed: [3] }), 0)).toContain("goals");
    expect(gameSlides(recap({ achievements: [{ id: "streak-7", name: "Perfekte Woche", tier: "silver", category: "streak" }] }), 0)).toContain("achievements");
    expect(gameSlides(recap({ topGames: [], longest: null }), 0)).toEqual(["intro", "outro"]);
  });

  it("findet den stärksten Tag und benennt Wochentage", () => {
    expect(bestGameDay(recap())?.secs).toBe(3600);
    expect(bestGameDay(recap({ daily: [0, 0, 0, 0, 0, 0, 0] }))).toBeNull();
    expect(weekdayLabels(recap())).toHaveLength(7);
  });

  it("vergleicht mit der Vorwoche und benennt Dateien", () => {
    expect(gameChangeText(7200, 3600)).toContain("100");
    expect(gameChangeText(100, 0)).not.toBe("");
    expect(gameFileName(recap(), "top", 2)).toBe("DARKCORE-Spiele-2026-KW50-2-top.png");
  });
});
