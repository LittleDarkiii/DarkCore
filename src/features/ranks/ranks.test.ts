import { describe, expect, it } from "vitest";
import type { CoreDna, RankState } from "../../lib/types";
import { CORE_STEP, coreShape, divisionOf, MAX_SPARKS, rankLabel, rankOf, rankProgress, shownRank } from "./ranks";
import { areaOf, KONAMI_LENGTH, konamiStep } from "./useAppUse";

const steps = Array.from({ length: 25 }, (_, i) => i * 100);
const state = (rp: number, step: number): RankState => ({ rp, step, steps, history: [], promotion: { from: 0, to: step, gained: rp } });
const dna = (over: Partial<CoreDna> = {}): CoreDna => ({ hours: new Array<number>(24).fill(0), games: [], totalSecs: 0, daysPlayed: 0, longestStreak: 0, completed: 0, since: null, ...over });

describe("Ränge", () => {
  it("benennt alle 25 Stufen", () => {
    const labels = Array.from({ length: 25 }, (_, i) => rankLabel(i));
    expect(new Set(labels).size).toBe(25);
    expect([labels[0], labels[5], labels[21], labels[24]]).toEqual(["IRON 1", "BRONZE 3", "IMMORTAL 1", "CORE"]);
    expect(divisionOf(CORE_STEP)).toBeNull();
    expect(rankOf(CORE_STEP)).toBe("CORE");
  });

  it("rechnet den Weg zum nächsten Rang", () => {
    expect(rankProgress(state(250, 2))).toEqual({ next: 3, missing: 50, percent: 50 });
    expect(rankProgress(state(9999, CORE_STEP))).toEqual({ next: null, missing: 0, percent: 100 });
  });

  it("zeigt die Vorschau nur in der Demo", () => {
    const real = state(250, 2);
    expect(shownRank(real, "24", false)).toMatchObject({ step: 2, rp: 250, preview: false });
    expect(shownRank(real, "24", true)).toMatchObject({ step: 24, preview: true, promotion: null });
    expect(shownRank(real, "", true)).toMatchObject({ step: 2, preview: false });
    expect(shownRank(real, "99", true)).toMatchObject({ step: 2, preview: false });
    expect(shownRank(null, "24", true)).toBeNull();
  });
});

describe("Der persönliche Kern", () => {
  it("entsteht aus der Spielgeschichte", () => {
    const hours = new Array<number>(24).fill(0);
    hours[20] = 400;
    hours[9] = 100;
    const s = coreShape(dna({ hours, games: [{ name: "A", secs: 300 }, { name: "B", secs: 100 }], longestStreak: 60, completed: 40 }));
    expect([s.flares[20], s.flares[9], s.flares[3]]).toEqual([1, 0.5, 0]);
    expect(s.rings).toEqual([0.75, 0.25]);
    expect(s.sparks).toBe(MAX_SPARKS);
    expect(s.peakHour).toBe(20);
    expect(s.pulse).toBeCloseTo(0.8);
  });

  it("bleibt ohne Daten gültig", () => {
    for (const s of [coreShape(null), coreShape(dna())]) {
      expect(s.flares).toHaveLength(24);
      expect([...s.flares, ...s.rings, s.pulse, s.hue].every(Number.isFinite)).toBe(true);
    }
  });
});

describe("Bereiche und Cheatcode", () => {
  it("ordnet Pfade ihrem Bereich zu", () => {
    const items = [{ id: "dashboard", path: "/" }, { id: "games", path: "/games" }];
    expect(areaOf("/", items)).toBe("dashboard");
    expect(areaOf("/games/12", items)).toBe("games");
    expect(areaOf("/gibtsnicht", items)).toBeNull();
  });

  it("erkennt den Code auch nach einem Fehlstart", () => {
    const type = (keys: string[]) => keys.reduce((at, k) => (at === KONAMI_LENGTH ? at : konamiStep(at, k)), 0);
    const code = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
    expect(type(code)).toBe(KONAMI_LENGTH);
    expect(type(["ArrowUp", ...code])).toBe(KONAMI_LENGTH);
    expect(type([...code.slice(0, 8), "B", "A"])).toBe(KONAMI_LENGTH);
    expect(type([...code.slice(0, 9), "x"])).toBe(0);
  });
});
