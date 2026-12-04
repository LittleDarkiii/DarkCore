import { describe, expect, it } from "vitest";
import type { Game } from "../../../lib/types";
import { candidates } from "./RandomGameWidget";
import { resolveOptions, WIDGETS } from "./registry";
import { rangeStart } from "./TopGamesWidget";

const game = (id: number, extra: Partial<Game> = {}) => ({ id, name: `G${id}`, exeExists: true, favorite: false, lastPlayedAt: null, ...extra }) as Game;

describe("Widget-Einstellungen", () => {
  it("ergänzt Standardwerte und verwirft Ungültiges", () => {
    const recent = WIDGETS.find((w) => w.id === "recent-games")!;
    expect(resolveOptions(recent, undefined)).toEqual({ count: "5" });
    expect(resolveOptions(recent, { count: "8" })).toEqual({ count: "8" });
    expect(resolveOptions(recent, { count: "99", fremd: "x" })).toEqual({ count: "5" });
    const system = WIDGETS.find((w) => w.id === "system")!;
    expect(resolveOptions(system, { gpu: "0", ram: "ja" })).toEqual({ gpu: "0", ram: "1", temps: "1" });
  });

  it("jede Option hat einen gültigen Standardwert", () => {
    for (const w of WIDGETS)
      for (const o of w.options ?? []) {
        if (o.toggle) expect(["0", "1"]).toContain(o.default);
        else expect(o.choices!.map((c) => c.value)).toContain(o.default);
      }
  });
});

describe("Neue Widgets", () => {
  it("wählt Kandidaten für den Zufallsvorschlag", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    const list = [
      game(1, { favorite: true, lastPlayedAt: "2026-12-03T10:00:00Z" }),
      game(2, { lastPlayedAt: "2026-10-01T10:00:00Z" }),
      game(3),
      game(4, { exeExists: false }),
    ];
    expect(candidates(list, "all", now).map((g) => g.id)).toEqual([1, 2, 3]);
    expect(candidates(list, "favorites", now).map((g) => g.id)).toEqual([1]);
    expect(candidates(list, "forgotten", now).map((g) => g.id)).toEqual([2, 3]);
  });

  it("berechnet den Beginn von Woche und Monat", () => {
    const thu = new Date(2026, 11, 3, 15, 0); // Donnerstag, 3. Dez. 2026
    expect(rangeStart("week", thu)).toBe("2026-11-30");
    expect(rangeStart("month", thu)).toBe("2026-12-01");
    expect(rangeStart("all", thu)).toBe("2000-01-01");
    const sun = new Date(2026, 11, 6, 9, 0);
    expect(rangeStart("week", sun)).toBe("2026-11-30");
  });
});
