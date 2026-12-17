import { describe, expect, it } from "vitest";
import type { Game } from "../../lib/types";
import { gameLabel, libraryGames, variantCounts, variantsOf } from "./variants";

const g = (id: number, name: string, parentId: number | null = null) => ({ id, name, parentId }) as Game;
const games = [g(1, "Minecraft"), g(2, "Pingucraft", 1), g(3, "Juhu", 1), g(4, "Elden Ring")];

describe("Varianten", () => {
  it("zeigt in der Bibliothek nur das übergeordnete Spiel", () => {
    expect(libraryGames(games, () => true).map((x) => x.id)).toEqual([1, 4]);
    // Suche nach einem Modpack findet „Minecraft“
    expect(libraryGames(games, (x) => x.name === "Pingucraft").map((x) => x.id)).toEqual([1]);
  });

  it("benennt Varianten mit dem übergeordneten Spiel", () => {
    expect(gameLabel(games[1], games)).toBe("Minecraft · Pingucraft");
    expect(gameLabel(games[3], games)).toBe("Elden Ring");
  });

  it("zählt und sortiert Varianten", () => {
    expect(variantCounts(games).get(1)).toBe(2);
    expect(variantsOf(1, games).map((x) => x.name)).toEqual(["Juhu", "Pingucraft"]);
  });
});
