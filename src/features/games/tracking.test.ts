import { describe, expect, it } from "vitest";
import { parseConfirmed, suspectReason } from "./tracking";

const g = (name: string, patch: Partial<{ source: string; externalId: string | null; track: boolean }> = {}) => ({
  name,
  source: "manual",
  externalId: null,
  track: true,
  ...patch,
});

describe("Spielzeit-Erfassung: verdächtige Programme", () => {
  it("erkennt bekannte Steam-Programme an ID und Name", () => {
    expect(suspectReason(g("Irgendwas", { source: "steam", externalId: "431960" }))).toBe("known");
    expect(suspectReason(g("Wallpaper Engine"))).toBe("known");
    expect(suspectReason(g("Elden Ring", { source: "steam", externalId: "1245620" }))).toBeNull();
  });

  it("erkennt auffällig lange Sitzungen", () => {
    // 520 Std. in 30 Sitzungen = Ø gut 17 Std.
    expect(suspectReason(g("Unbekannt"), { secs: 520 * 3600, sessions: 30 })).toBe("long");
    // viel gespielt, aber normale Sitzungen
    expect(suspectReason(g("Valorant"), { secs: 400 * 3600, sessions: 300 })).toBeNull();
    // lange Sitzung, aber zu wenig insgesamt
    expect(suspectReason(g("Neu"), { secs: 8 * 3600, sessions: 1 })).toBeNull();
  });

  it("meldet nichts, wenn die Erfassung schon aus ist", () => {
    expect(suspectReason(g("Wallpaper Engine", { track: false }))).toBeNull();
  });

  it("liest bestätigte Spiele robust", () => {
    expect(parseConfirmed(undefined)).toEqual([]);
    expect(parseConfirmed("kaputt")).toEqual([]);
    expect(parseConfirmed("[1,\"x\",3]")).toEqual([1, 3]);
  });
});
