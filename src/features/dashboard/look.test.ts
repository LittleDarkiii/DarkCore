import { describe, expect, it } from "vitest";
import { greetingFor, parseBackground, readLook } from "./look";

describe("Dashboard-Aussehen", () => {
  it("hat sinnvolle Standardwerte (wie bisher)", () => {
    expect(readLook({})).toEqual({
      showHero: true,
      greeting: "auto",
      greetingText: "",
      clock24: true,
      seconds: true,
      showDate: true,
      background: { kind: "none" },
      dim: 55,
      blur: 0,
      everywhere: true,
    });
    expect(readLook({ "dash.bg.everywhere": "0" }).everywhere).toBe(false);
  });

  it("liest Einstellungen und begrenzt Werte", () => {
    const l = readLook({
      "dash.hero": "0",
      "dash.greeting": "custom",
      "dash.greeting.text": "Bereit für die nächste Runde?",
      "dash.clock": "12",
      "dash.clock.seconds": "0",
      "dash.date": "0",
      "dash.bg": "game:7",
      "dash.bg.dim": "250",
      "dash.bg.blur": "-3",
    });
    expect(l).toMatchObject({ showHero: false, greeting: "custom", clock24: false, seconds: false, showDate: false, dim: 90, blur: 0 });
    expect(l.background).toEqual({ kind: "game", gameId: 7 });
    expect(readLook({ "dash.greeting": "quatsch" }).greeting).toBe("auto");
  });

  it("akzeptiert als Hintergrund-Datei nur einen Dateinamen", () => {
    expect(parseBackground("file:abc.png")).toEqual({ kind: "file", file: "abc.png" });
    expect(parseBackground("file:..\\..\\x.png")).toEqual({ kind: "none" });
    expect(parseBackground("file:C:/x.png")).toEqual({ kind: "none" });
    expect(parseBackground("special:christmas")).toEqual({ kind: "special", id: "christmas" });
    expect(parseBackground("special:anderes")).toEqual({ kind: "none" });
    expect(parseBackground("game:abc")).toEqual({ kind: "none" });
    expect(parseBackground(undefined)).toEqual({ kind: "none" });
  });

  it("begrüßt passend zur Tageszeit", () => {
    expect([6, 12, 19, 2].map(greetingFor)).toEqual(["Guten Morgen", "Guten Tag", "Guten Abend", "Gute Nacht"]);
  });
});
