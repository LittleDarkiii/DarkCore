// My Games: Filter nach mehreren Kategorien (ohne Oberfläche, testbar).
import type { Game } from "../../lib/types";

/**
 * Passt ein Spiel zu den gewählten Kategorien?
 * Keine Auswahl = alle Spiele. `matchAll` = das Spiel muss JEDE gewählte Kategorie haben, sonst reicht EINE.
 * Groß-/Kleinschreibung spielt keine Rolle.
 */
export function matchesCategories(game: Pick<Game, "categories">, selected: string[], matchAll: boolean): boolean {
  if (selected.length === 0) return true;
  const own = new Set(game.categories.map((c) => c.toLowerCase()));
  const test = (c: string) => own.has(c.toLowerCase());
  return matchAll ? selected.every(test) : selected.some(test);
}

/** Gewählte Kategorie an- oder abwählen. */
export function toggleCategory(selected: string[], c: string): string[] {
  return selected.includes(c) ? selected.filter((x) => x !== c) : [...selected, c];
}
