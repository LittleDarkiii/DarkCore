import { describe, expect, it } from "vitest";
import { normalize, score, search, type PaletteItem } from "./search";

const item = (id: string, group: PaletteItem["group"], label: string, keywords?: string[]): PaletteItem => ({
  id,
  group,
  label,
  keywords,
  run: () => undefined,
});

const items = [
  item("p-games", "pages", "My Games"),
  item("p-stats", "pages", "Statistiken", ["statistics"]),
  item("g-valo", "games", "VALORANT", ["Shooter"]),
  item("g-elden", "games", "Elden Ring", ["Soulslike"]),
  item("a-mini", "actions", "Mini-Modus ein/aus"),
  item("s-disc", "shortcuts", "Discord"),
];

describe("Command Palette: Suche", () => {
  it("normalisiert Groß-/Kleinschreibung und Umlaute", () => {
    expect(normalize("  Überblick ")).toBe("uberblick");
  });

  it("bewertet Anfang höher als Mitte", () => {
    expect(score({ label: "Elden Ring" }, "eld")).toBeGreaterThan(score({ label: "Elden Ring" }, "ring"));
    expect(score({ label: "Elden Ring" }, "ring")).toBeGreaterThan(score({ label: "Elden Ring" }, "den"));
    expect(score({ label: "Elden Ring" }, "xyz")).toBe(0);
  });

  it("findet über Schlüsselwörter und Abkürzungen", () => {
    expect(search(items, "statistics").map((i) => i.id)).toEqual(["p-stats"]);
    expect(search(items, "shooter").map((i) => i.id)).toEqual(["g-valo"]);
    expect(search(items, "mgm").map((i) => i.id)).toContain("p-games");
    expect(search(items, "modus mini").map((i) => i.id)).toEqual(["a-mini"]);
  });

  it("zeigt ohne Suche nach Gruppen sortiert", () => {
    expect(search(items, "").map((i) => i.group)).toEqual(["actions", "pages", "pages", "games", "games", "shortcuts"]);
    expect(search(items, "", { perGroup: 1 }).map((i) => i.id)).toEqual(["a-mini", "p-games", "g-valo", "s-disc"]);
  });
});
