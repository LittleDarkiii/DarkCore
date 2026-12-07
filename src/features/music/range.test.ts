import { describe, expect, it } from "vitest";
import { clock, musicRange } from "./range";

describe("Musik-Zeiträume", () => {
  const sunday = new Date(2026, 11, 6, 21, 0); // Sonntag, 6. Dez. 2026

  it("berechnet Tag, Woche, Monat, Jahr und insgesamt", () => {
    expect(musicRange("today", sunday)).toEqual({ from: "2026-12-06", to: "2026-12-06" });
    expect(musicRange("week", sunday)).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(musicRange("month", sunday)).toEqual({ from: "2026-12-01", to: "2026-12-06" });
    expect(musicRange("year", sunday)).toEqual({ from: "2026-01-01", to: "2026-12-06" });
    expect(musicRange("all", sunday).from).toBe("2000-01-01");
  });

  it("zeigt Songlängen als Minuten:Sekunden", () => {
    expect(clock(382)).toBe("6:22");
    expect(clock(5.9)).toBe("0:05");
    expect(clock(null)).toBe("–");
  });
});
