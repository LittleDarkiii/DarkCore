import { describe, expect, it } from "vitest";
import type { Bucket, Stats } from "../../lib/types";
import { goalProgress, goalStreak, parseGoals, withinGoal } from "./goals";

const b = (...hours: number[]): Bucket[] => hours.map((h, i) => ({ start: `2026-12-${String(i + 1).padStart(2, "0")}`, secs: h * 3600 }));

describe("Ziele & Serien", () => {
  it("liest Zielwerte robust ein", () => {
    expect(parseGoals({})).toEqual({ weekly: 0, daily: 0, kind: "target" });
    expect(parseGoals({ "goals.weeklyHours": "7,5", "goals.dailyMinutes": "30", "goals.kind": "limit" })).toEqual({
      weekly: 27000,
      daily: 1800,
      kind: "limit",
    });
    expect(parseGoals({ "goals.weeklyHours": "-3" }).weekly).toBe(0);
    expect(parseGoals({ "goals.weeklyHours": "999" }).weekly).toBe(168 * 3600);
  });

  it("prüft Ziel und Grenze", () => {
    expect(withinGoal(3600, 3600, "target")).toBe(true);
    expect(withinGoal(3599, 3600, "target")).toBe(false);
    expect(withinGoal(3601, 3600, "limit")).toBe(false);
  });

  it("zählt Serien rückwärts", () => {
    const goal = 10 * 3600;
    // Ziel: laufende Woche (12 h) zählt schon mit
    expect(goalStreak(b(2, 11, 10, 12), goal, "target")).toBe(3);
    // laufende Woche noch nicht erreicht → nur die abgeschlossenen
    expect(goalStreak(b(2, 11, 10, 3), goal, "target")).toBe(2);
    // Grenze: laufende Woche zählt nie (sie ist noch nicht vorbei)
    expect(goalStreak(b(12, 4, 8, 1), goal, "limit")).toBe(2);
    expect(goalStreak(b(1, 2), 0, "target")).toBe(0);
  });

  it("berechnet Fortschritt nur für gesetzte Ziele", () => {
    const stats = { weekSecs: 5 * 3600, todaySecs: 0, weekly: b(10, 5), daily: b(0) } as Stats;
    const p = goalProgress(stats, { weekly: 10 * 3600, daily: 0, kind: "target" });
    expect(p.daily).toBeNull();
    expect(p.weekly).toMatchObject({ percent: 50, met: false, streak: 1 });
  });
});
