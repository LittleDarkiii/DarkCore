import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contrast, darken, THEMES } from "../../lib/theme";
import { createParticles, type ParticleKind } from "./particles";
import { easterSunday, nextCheckMs, pickSeason, pickSpecial, SEASON_AUTO_SETTING, SEASON_PREVIEW_SETTING, seasonAt, specialAt, SEASONS } from "./seasons";
import { isOpened } from "./gift";

const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => seasonAt(new Date(y, m - 1, d, h, min, s))?.id ?? null;

describe("Saison-Kalender", () => {
  it("berechnet Ostern richtig (veröffentlichte Termine)", () => {
    const known: [number, number, number][] = [
      [1961, 4, 2], [2000, 4, 23], [2008, 3, 23], [2011, 4, 24], [2019, 4, 21], [2024, 3, 31], [2025, 4, 20], [2026, 4, 5],
      [2027, 3, 28], [2028, 4, 16], [2029, 4, 1], [2030, 4, 21], [2035, 3, 25], [2038, 4, 25], [2049, 4, 18], [2076, 4, 19],
    ];
    for (const [y, m, d] of known) expect(easterSunday(y)).toEqual(new Date(y, m - 1, d));
  });

  it.each([2026, 2027, 2031, 2040])("schaltet %i an den festen Grenzen um", (y) => {
    expect(at(y, 11, 30, 23, 59, 59)).toBe(null);
    expect(at(y, 12, 1)).toBe("christmas");
    expect(at(y, 12, 26, 23, 59, 59)).toBe("christmas");
    expect(at(y, 12, 27)).toBe(null);
    expect(at(y, 12, 30, 23, 59, 59)).toBe(null);
    expect(at(y, 12, 31)).toBe("newyear");
    expect(at(y, 12, 31, 23, 59, 59)).toBe("newyear");
    expect(at(y + 1, 1, 1)).toBe("newyear");
    expect(at(y + 1, 1, 1, 23, 59, 59)).toBe("newyear");
    expect(at(y + 1, 1, 2)).toBe(null);
    expect(at(y, 10, 29, 23, 59, 59)).toBe(null);
    expect(at(y, 10, 30)).toBe("halloween");
    expect(at(y, 11, 1, 23, 59, 59)).toBe("halloween");
    expect(at(y, 11, 2)).toBe(null);
  });

  it("gilt von Karfreitag bis einschließlich Ostermontag, auch bei Zeitumstellung (2027) und Monatswechsel (2024, 2029)", () => {
    expect([at(2027, 3, 25, 23, 59, 59), at(2027, 3, 26), at(2027, 3, 29, 23, 59, 59), at(2027, 3, 30)]).toEqual([null, "easter", "easter", null]);
    expect([at(2024, 3, 28, 23, 59, 59), at(2024, 3, 29), at(2024, 4, 1, 23, 59, 59), at(2024, 4, 2)]).toEqual([null, "easter", "easter", null]);
    expect([at(2029, 3, 29, 23, 59, 59), at(2029, 3, 30), at(2029, 4, 2, 23, 59, 59), at(2029, 4, 3)]).toEqual([null, "easter", "easter", null]);
  });

  it("überschneidet sich nie", () => {
    for (let y = 2026; y < 2100; y++) {
      const ranges = SEASONS.map((s) => s.range(y)).sort((a, b) => +a.start - +b.start);
      ranges.slice(1).forEach((r, i) => expect(+r.start).toBeGreaterThanOrEqual(+ranges[i]!.end));
    }
  });

  it("prüft genau um Mitternacht und sonst jede Minute", () => {
    expect(nextCheckMs(new Date(2026, 11, 26, 23, 59, 50))).toBe(10_000);
    expect(nextCheckMs(new Date(2026, 11, 26, 12))).toBe(60_000);
  });
});

describe("Auswahl", () => {
  const pick = (s: Record<string, string>, demo: boolean) => pickSeason(s, "christmas", demo)?.id ?? null;
  it("folgt dem Datum, solange der Schalter an ist (Standard)", () => {
    expect(pick({}, false)).toBe("christmas");
    expect(pick({ [SEASON_AUTO_SETTING]: "0" }, false)).toBe(null);
  });
  it("beachtet die Vorschau nur in der Demo", () => {
    expect(pick({ [SEASON_PREVIEW_SETTING]: "halloween" }, false)).toBe("christmas");
    expect(pick({ [SEASON_PREVIEW_SETTING]: "off" }, false)).toBe("christmas");
    expect(pick({ [SEASON_PREVIEW_SETTING]: "halloween" }, true)).toBe("halloween");
    expect(pick({ [SEASON_PREVIEW_SETTING]: "off" }, true)).toBe(null);
    expect(pick({ [SEASON_PREVIEW_SETTING]: "" }, true)).toBe("christmas");
    expect(pick({ [SEASON_PREVIEW_SETTING]: "easter", [SEASON_AUTO_SETTING]: "0" }, true)).toBe("easter");
  });
});

describe("Weihnachts-Special", () => {
  it("läuft jedes Jahr genau vom 24. bis einschließlich 26.12.", () => {
    for (let y = 2026; y <= 2060; y++) {
      expect(specialAt(new Date(y, 11, 23, 23, 59, 59))).toBe(null);
      expect(specialAt(new Date(y, 11, 24))).toBe("christmas");
      expect(specialAt(new Date(y, 11, 26, 23, 59, 59))).toBe("christmas");
      expect(specialAt(new Date(y, 11, 27))).toBe(null);
      expect(specialAt(new Date(y, 11, 31))).toBe(null);
    }
  });
  it("hängt am Schalter, die Vorschau zählt nur in der Demo", () => {
    const on = { [SEASON_PREVIEW_SETTING]: "christmas-special" };
    expect(pickSpecial({}, "christmas", false)).toBe("christmas");
    expect(pickSpecial({ [SEASON_AUTO_SETTING]: "0" }, "christmas", false)).toBe(null);
    expect(pickSpecial(on, null, false)).toBe(null);
    expect(pickSpecial(on, null, true)).toBe("christmas");
    expect(pickSeason(on, null, true)?.id).toBe("christmas");
    // Andere Vorschauen zeigen das Special auch an Heiligabend nicht
    for (const p of ["off", "christmas", "easter"]) expect(pickSpecial({ [SEASON_PREVIEW_SETTING]: p }, "christmas", true)).toBe(null);
  });
  it("legt jedes Jahr eine neue Box hin", () => {
    const now = new Date(2027, 11, 24);
    expect([isOpened("", now), isOpened("2026", now), isOpened("2027", now)]).toEqual([false, false, true]);
  });
});

describe("Farben", () => {
  it("bleiben auf den Karten jedes Designs gut lesbar (mindestens 4:1)", () => {
    for (const s of SEASONS)
      for (const theme of THEMES) expect(contrast(s.colors[0], darken(theme.vars["--dc-bg-card"]!, s.shade ?? 1)), `${s.id}/${theme.id}`).toBeGreaterThanOrEqual(4);
  });
});

describe("Partikel", () => {
  const fakeCtx = () => new Proxy({} as Record<string, unknown>, { get: (t, k: string) => t[k] ?? (() => undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
  const kinds: ParticleKind[] = ["snow", "petals", "fireworks"];
  it.each(kinds)("%s läuft lange ohne Fehler, auch im Mini-Modus", (kind) => {
    for (const mini of [false, true]) {
      const p = createParticles(kind, { w: 300, h: 200, colors: ["#ffffff"], mini });
      for (let i = 0; i < 3000; i++) p.step(1 / 30, 300, 200);
      expect(() => p.draw(fakeCtx(), 300, 200)).not.toThrow();
    }
  });
  it("Feuerwerk ruht zwischen den Raketen und zündet danach wieder", () => {
    const p = createParticles("fireworks", { w: 300, h: 200, colors: ["#ffffff"], mini: true });
    let rests = 0;
    for (let i = 0; i < 2000; i++) {
      p.step(1 / 30, 300, 200);
      if (p.rest!() > 0) {
        rests++;
        p.step(1 / 30, 300, 200);
        expect(p.rest!()).toBe(0); // jetzt fliegen wieder Funken
      }
    }
    expect(rests).toBeGreaterThan(3);
  });
});

describe("Uhr", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("window", {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  it("wechselt im laufenden Betrieb genau um 00:00 Uhr", async () => {
    vi.setSystemTime(new Date(2026, 11, 26, 23, 58, 30));
    const { startSeasonClock, useSeasonClock } = await import("./useSeason");
    const stop = startSeasonClock();
    expect(useSeasonClock.getState().byDate).toBe("christmas");
    vi.advanceTimersByTime(89_000);
    expect(useSeasonClock.getState().byDate).toBe("christmas");
    vi.advanceTimersByTime(1_000);
    expect(useSeasonClock.getState().byDate).toBe(null);
    vi.advanceTimersByTime(4 * 86_400_000);
    expect(useSeasonClock.getState().byDate).toBe("newyear");
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("schaltet das Special um 00:00 Uhr ein und aus, obwohl der Modus gleich bleibt", async () => {
    vi.setSystemTime(new Date(2026, 11, 23, 23, 59, 30));
    const { startSeasonClock, useSeasonClock } = await import("./useSeason");
    const stop = startSeasonClock();
    const special = () => useSeasonClock.getState().special;
    vi.advanceTimersByTime(29_000);
    expect(special()).toBe(null);
    vi.advanceTimersByTime(1_000);
    expect(special()).toBe("christmas");
    vi.advanceTimersByTime(3 * 86_400_000 - 1_000);
    expect(special()).toBe("christmas");
    vi.advanceTimersByTime(1_000);
    expect(special()).toBe(null);
    stop();
  });
});
