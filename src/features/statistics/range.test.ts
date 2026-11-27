import { describe, expect, it } from "vitest";
import type { PlaySession } from "../../lib/types";
import { dayKey, groupByDay, rangeOf } from "./range";

const session = (id: number, startedAt: Date, durationSecs: number): PlaySession => ({
  id,
  gameId: 1,
  gameName: "Test",
  startedAt: startedAt.toISOString(),
  endedAt: startedAt.toISOString(),
  durationSecs,
  source: "tracked",
  note: "",
});

describe("Statistik-Zeiträume", () => {
  it("bildet Tag, Woche und Monat", () => {
    expect(rangeOf("daily", "2026-11-25")).toMatchObject({ from: "2026-11-25", to: "2026-11-25" });
    expect(rangeOf("daily", "2026-11-25").title).toContain("25. November 2026");
    expect(rangeOf("weekly", "2026-11-23")).toMatchObject({ from: "2026-11-23", to: "2026-11-29" });
    expect(rangeOf("weekly", "2026-11-23").title).toContain("KW 48");
    expect(rangeOf("monthly", "2026-02-01")).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(rangeOf("monthly", "2026-12-01").to).toBe("2026-12-31");
  });

  it("gruppiert den Verlauf nach Tagen mit Summe", () => {
    const now = new Date(2026, 10, 27, 20, 0);
    const list = [
      session(4, new Date(2026, 10, 27, 18, 0), 3600),
      session(3, new Date(2026, 10, 27, 12, 0), 600),
      session(2, new Date(2026, 10, 26, 22, 0), 1800),
      session(1, new Date(2026, 10, 20, 15, 0), 900),
    ];
    const groups = groupByDay(list, now);
    expect(groups.map((g) => g.label.split(",")[0])).toEqual(["Heute", "Gestern", "Freitag"]);
    expect(groups[0]).toMatchObject({ day: dayKey(now), totalSecs: 4200 });
    expect(groups[0]!.sessions.map((s) => s.id)).toEqual([4, 3]);
  });
});
