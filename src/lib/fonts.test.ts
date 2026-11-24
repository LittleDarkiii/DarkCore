import { describe, expect, it } from "vitest";
import { cssFamily, fontStacks, parseFont } from "./fonts";

describe("Schriftarten", () => {
  it("liest die Einstellung und fällt auf den Standard zurück", () => {
    expect(parseFont("preset:scifi")).toMatchObject({ kind: "preset", preset: { id: "scifi" } });
    expect(parseFont("system:Bahnschrift")).toEqual({ kind: "system", family: "Bahnschrift" });
    expect(parseFont("custom:meine-schrift.ttf")).toEqual({ kind: "custom", file: "meine-schrift.ttf" });
    for (const bad of [undefined, "", "preset:gibtsnicht", "system:", "quatsch"]) {
      expect(parseFont(bad)).toMatchObject({ kind: "preset", preset: { id: "darkcore" } });
    }
  });

  it("baut sichere CSS-Werte mit Ersatzschrift", () => {
    expect(cssFamily('Evil"; } body { x')).toBe('"Evil  body  x"');
    const sys = fontStacks(parseFont("system:Bahnschrift"));
    expect(sys.display).toBe(sys.ui);
    expect(sys.ui.startsWith('"Bahnschrift", ')).toBe(true);
    const std = fontStacks(parseFont("preset:darkcore"));
    expect(std.display.startsWith('"Oxanium Variable"')).toBe(true);
    expect(std.ui.startsWith('"Inter Variable"')).toBe(true);
  });
});
