import { describe, expect, it } from "vitest";
import { matchesCategories, toggleCategory } from "./filter";

const g = (...categories: string[]) => ({ categories });

describe("Kategorien-Filter", () => {
  it("zeigt ohne Auswahl alle Spiele", () => {
    expect(matchesCategories(g(), [], false)).toBe(true);
    expect(matchesCategories(g("Shooter"), [], true)).toBe(true);
  });

  it("reicht standardmäßig EINE der gewählten Kategorien", () => {
    expect(matchesCategories(g("Shooter"), ["Shooter", "RPG"], false)).toBe(true);
    expect(matchesCategories(g("Simulation"), ["Shooter", "RPG"], false)).toBe(false);
  });

  it("verlangt mit „alle“ JEDE gewählte Kategorie", () => {
    expect(matchesCategories(g("Shooter", "Koop"), ["shooter", "Koop"], true)).toBe(true);
    expect(matchesCategories(g("Shooter"), ["Shooter", "Koop"], true)).toBe(false);
  });

  it("wählt an und ab", () => {
    expect(toggleCategory(["A"], "B")).toEqual(["A", "B"]);
    expect(toggleCategory(["A", "B"], "A")).toEqual(["B"]);
  });
});
