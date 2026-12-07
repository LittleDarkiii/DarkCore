import { describe, expect, it } from "vitest";
import type { RecentPlay } from "../../lib/types";
import { accentFromPixels, change, favoriteTimes, groupByDay, livePosition, previousRange } from "./insights";

describe("Musik-Auswertungen", () => {
  it("findet den gleich langen Zeitraum davor", () => {
    const now = new Date(2026, 11, 9); // Mittwoch, 9. Dezember
    expect(previousRange("today", now)).toMatchObject({ from: "2026-12-08", to: "2026-12-08" });
    expect(previousRange("week", now)).toMatchObject({ from: "2026-11-30", to: "2026-12-02", label: "Vorwoche" });
    expect(previousRange("month", now)).toMatchObject({ from: "2026-11-01", to: "2026-11-09" });
    expect(previousRange("month", new Date(2026, 2, 31))).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(previousRange("year", now)).toMatchObject({ from: "2025-01-01", to: "2025-12-09" });
    expect(previousRange("year", new Date(2028, 1, 29))).toMatchObject({ to: "2027-02-28" });
    expect(previousRange("all", now)).toBeNull();
  });

  it("rechnet die Veränderung in Prozent", () => {
    expect(change(118, 100)).toBe(18);
    expect(change(50, 100)).toBe(-50);
    expect(change(10, 0)).toBeNull();
  });

  it("findet die Lieblingszeit", () => {
    const hours = Array.from({ length: 7 }, () => Array(24).fill(0));
    hours[4][20] = 3000;
    hours[5][9] = 1000;
    hours[5][10] = 2500;
    const f = favoriteTimes(hours)!;
    expect(f.hour).toBe(20);
    expect(f.day).toBe(5);
    expect(f.text).toBe("Am meisten hörst du abends zwischen 20 und 21 Uhr, am liebsten Samstags.");
    expect(favoriteTimes(Array.from({ length: 7 }, () => Array(24).fill(0)))).toBeNull();
  });

  it("zählt die Position beim Abspielen weiter", () => {
    const base = { positionSecs: 30, durationSecs: 200, playing: true, sampledAt: "2026-12-07T18:00:00Z" };
    const t = Date.parse(base.sampledAt);
    expect(livePosition(base, t + 4000)).toBe(34);
    expect(livePosition({ ...base, playing: false }, t + 4000)).toBe(30);
    expect(livePosition({ ...base, positionSecs: 198 }, t + 9000)).toBe(200);
    expect(livePosition({ ...base, positionSecs: null }, t)).toBeNull();
  });

  it("gruppiert den Verlauf nach Tagen", () => {
    const p = (id: number, startedAt: string) => ({ id, startedAt }) as RecentPlay;
    const g = groupByDay([p(3, "2026-12-07T20:00:00"), p(2, "2026-12-07T09:00:00"), p(1, "2026-12-06T22:00:00")]);
    expect(g.map((x) => [x.day, x.plays.map((y) => y.id)])).toEqual([
      ["2026-12-07", [3, 2]],
      ["2026-12-06", [1]],
    ]);
  });

  it("nimmt kräftige Farben aus dem Cover und hellt dunkle auf", () => {
    // halb grau, halb kräftig rot → rot dominiert
    const px = [128, 128, 128, 255, 220, 30, 30, 255];
    const c = accentFromPixels(px)!;
    expect(parseInt(c.slice(1, 3), 16)).toBeGreaterThan(parseInt(c.slice(3, 5), 16) + 60);
    expect(accentFromPixels([60, 10, 10, 255])).toBe("#aa1c1c");
    expect(accentFromPixels([0, 0, 0, 255, 5, 5, 5, 0])).toBeNull();
  });
});

describe("Lieblingszeit spät abends", () => {
  it("schreibt 23–24 Uhr statt 23–0 Uhr", () => {
    const hours = Array.from({ length: 7 }, () => Array(24).fill(0));
    hours[0][23] = 100;
    expect(favoriteTimes(hours)!.text).toBe("Am meisten hörst du nachts zwischen 23 und 24 Uhr, am liebsten Montags.");
  });
});
