import { describe, expect, it } from "vitest";
import { nextStreak } from "../../lib/store/achievements";
import type { Achievement } from "../../lib/types";
import { filterAchievements, parseShowcase, remaining, showcase, unlockedByDate, upcoming, visibleAchievements } from "./achievements";

const a = (id: string, patch: Partial<Achievement> = {}): Achievement => ({
  id,
  group: "games",
  category: "games",
  tier: "bronze",
  rp: 10,
  name: id,
  description: "",
  percent: 0,
  value: 0,
  target: 10,
  days: 0,
  daysTarget: 0,
  gameId: null,
  gameName: null,
  subject: null,
  art: null,
  unlockedAt: null,
  seen: false,
  ...patch,
});

describe("Erfolge", () => {
  it("blendet Musik-Erfolge ohne Musik-Modul aus", () => {
    const list = [a("g"), a("m", { group: "music", category: "artist" })];
    expect(visibleAchievements(list, { "module.music": "1" }).map((x) => x.id)).toEqual(["g", "m"]);
    expect(visibleAchievements(list, { "module.music": "0" }).map((x) => x.id)).toEqual(["g"]);
  });

  it("sucht und filtert, ohne Geheimes zu verraten", () => {
    const list = [a("Marathon", { unlockedAt: "2026-01-01" }), a("Kosmos", { tier: "gold" }), a("s", { tier: "secret", name: null, description: null })];
    const ids = (q: string, status: "all" | "open" | "done" = "all", tier: "" | "gold" | "secret" = "") => filterAchievements(list, q, status, tier).map((x) => x.id);
    expect(ids("")).toHaveLength(3);
    expect(ids("mara")).toEqual(["Marathon"]);
    expect(ids("", "open")).toEqual(["Kosmos", "s"]);
    expect(ids("", "done")).toEqual(["Marathon"]);
    expect(ids("", "all", "gold")).toEqual(["Kosmos"]);
    // Ein verschlossenes Geheimnis taucht in der Suche nie auf
    expect(ids("s", "all", "secret")).toEqual([]);
  });

  it("sagt, was noch fehlt", () => {
    const hours = { category: "game" as const, target: 36000, daysTarget: 3 };
    expect(remaining(a("x", { ...hours, value: 25200, days: 3 }))).toBe("noch 3 Std.");
    expect(remaining(a("x", { ...hours, value: 35990, days: 3 }))).toBe("noch 1 Min.");
    expect(remaining(a("x", { ...hours, value: 40000, days: 1 }))).toBe("noch 2 Spieltage");
    expect(remaining(a("x", { value: 9 }))).toBe("noch 1 Spiel");
    expect(remaining(a("x", { category: "artist", target: 36000, value: 30000 }))).toBe("noch 1 Std. 40 Min.");
    expect(remaining(a("x", { category: "song", target: 50, value: 48 }))).toBe("noch 2-mal hören");
    expect(remaining(a("x", { category: "musicStreak", target: 7, value: 3 }))).toBe("aktuell 3 von 7 Tagen am Stück");
    expect(remaining(a("x", { category: "hidden" }))).toBe("");
    expect(remaining(a("x", { unlockedAt: "2026-01-01T00:00:00Z" }))).toBe("");
  });

  it("nennt je Bereich nur die nächste Stufe und nie versteckte", () => {
    const list = [
      a("g1", { unlockedAt: "2026-01-01T00:00:00Z", percent: 100 }),
      a("g2", { percent: 40 }),
      a("g3", { percent: 20 }),
      a("s1", { category: "streak", percent: 80 }),
      a("t1", { category: "total", percent: 0 }),
      a("h1", { category: "hidden", percent: 90 }),
    ];
    expect(upcoming(list, 3).map((x) => x.id)).toEqual(["s1", "g2"]);
  });

  it("zeigt die Auswahl, sonst die neuesten", () => {
    const list = [a("a", { unlockedAt: "2026-01-01T00:00:00Z" }), a("b", { unlockedAt: "2026-02-01T00:00:00Z" }), a("c")];
    expect(unlockedByDate(list).map((x) => x.id)).toEqual(["b", "a"]);
    expect(showcase(list, undefined).map((x) => x.id)).toEqual(["b", "a"]);
    expect(showcase(list, '["a","c","weg"]').map((x) => x.id)).toEqual(["a"]);
    expect(parseShowcase("kaputt")).toEqual([]);
    expect(parseShowcase('["1","1","2","3","4","5","6"]')).toHaveLength(5);
  });

  it("misst den nächsten Serien-Erfolg an der aktuellen Serie", () => {
    const list = [a("s3", { category: "streak", target: 3, unlockedAt: "x" }), a("s7", { category: "streak", target: 7, value: 5 })];
    expect(nextStreak(list)).toEqual({ name: "s7", days: 2 });
    expect(nextStreak(list.slice(0, 1))).toBeNull();
    expect(nextStreak(null)).toBeNull();
  });
});
