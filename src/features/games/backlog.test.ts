import { describe, expect, it } from "vitest";
import type { Game } from "../../lib/types";
import { clampProgress, completionRate, groupBacklog } from "./backlog";

const game = (id: number, patch: Partial<Game>): Game =>
  ({
    id,
    name: `Spiel ${id}`,
    lastPlayedAt: null,
    backlogStatus: null,
    progress: null,
    backlogUpdatedAt: null,
    categories: [],
    ...patch,
  }) as Game;

describe("Backlog", () => {
  const games = [
    game(1, { backlogStatus: "playing", lastPlayedAt: "2026-12-01T10:00:00Z" }),
    game(2, { backlogStatus: "playing", lastPlayedAt: "2026-12-10T10:00:00Z" }),
    game(3, { backlogStatus: "planned", backlogUpdatedAt: "2026-12-02T10:00:00Z" }),
    game(4, { backlogStatus: "planned", backlogUpdatedAt: "2026-12-05T10:00:00Z" }),
    game(5, { backlogStatus: "completed", progress: 100 }),
    game(6, { backlogStatus: "dropped" }),
    game(7, {}),
  ];

  it("gruppiert nach Status und sortiert sinnvoll", () => {
    const g = groupBacklog(games);
    expect(g.playing.map((x) => x.id)).toEqual([2, 1]);
    expect(g.planned.map((x) => x.id)).toEqual([4, 3]);
    expect(g.completed.map((x) => x.id)).toEqual([5]);
    expect(g.dropped.map((x) => x.id)).toEqual([6]);
  });

  it("berechnet die Quote ohne abgebrochene Spiele", () => {
    expect(completionRate(groupBacklog(games))).toBe(20);
    expect(completionRate(groupBacklog([]))).toBeNull();
  });

  it("begrenzt den Fortschritt", () => {
    expect(clampProgress(-5)).toBe(0);
    expect(clampProgress(42.6)).toBe(43);
    expect(clampProgress(180)).toBe(100);
  });
});
