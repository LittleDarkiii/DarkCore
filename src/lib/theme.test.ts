import { describe, expect, it } from "vitest";
import { activeGradient, GRADIENTS, leadColor, mix, onGradient, parseGradient, THEMES, worstContrast } from "./theme";

describe("Farbverläufe", () => {
  it("liest nur zwei oder drei gültige Farben", () => {
    expect(parseGradient("#112233, #aabbcc")).toEqual(["#112233", "#aabbcc"]);
    for (const bad of ["", "#112233", "#112233,rot", "#1,#2,#3", "#112233,#112233,#112233,#112233", "#112233,url(x)", undefined]) expect(parseGradient(bad)).toBeNull();
  });
  it("ist nur an, wenn eingeschaltet, und fällt bei kaputtem Wert auf den ersten zurück", () => {
    expect(activeGradient("0", "#112233,#aabbcc")).toBeNull();
    expect(activeGradient("1", "#112233,#aabbcc")).toEqual(["#112233", "#aabbcc"]);
    expect(activeGradient("1", "kaputt")).toEqual(GRADIENTS[0]!.stops);
  });
  it("jede Vorlage ist in jedem Design und mit Schrift darauf lesbar", () => {
    for (const g of GRADIENTS) {
      expect(parseGradient(g.stops.join(",")), g.id).not.toBeNull();
      for (const theme of THEMES) expect(worstContrast(g.stops, theme.vars["--dc-bg-card"]!), `${g.id}/${theme.id}`).toBeGreaterThanOrEqual(4);
      expect(worstContrast(g.stops, onGradient(g.stops)), g.id).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("nimmt als feste Farbe die Mitte, außer sie ist zu dunkel", () => {
    expect(leadColor(["#5EEAD4", "#A78BFA", "#F472B6"])).toBe("#A78BFA");
    expect(leadColor(["#5EEAD4", "#101010", "#F472B6"])).toBe("#5EEAD4");
  });
  it("mischt die Mitte", () => expect(mix("#000000", "#ffffff")).toBe("#808080"));
});
