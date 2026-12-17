// Varianten eines Spiels (z. B. Minecraft: Vanilla, CurseForge-Modpacks, Modrinth-Profile, Lunar Client).
// In der Bibliothek erscheint nur das übergeordnete Spiel; die Varianten stehen in seinem Profil.
import type { Game } from "../../lib/types";

/** Woher eine Variante kommt (für die Anzeige im Profil). */
export const VARIANT_SOURCE: Record<string, string> = {
  minecraft: "Minecraft Launcher",
  curseforge: "CurseForge",
  modrinth: "Modrinth",
  lunar: "Lunar Client",
};

/** Varianten eines Spiels, sortiert nach Name. */
export function variantsOf(parentId: number, games: Game[]): Game[] {
  return games.filter((g) => g.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name));
}

/** Anzeigename: bei Varianten „Minecraft · Pingucraft“, sonst der Name. */
export function gameLabel(game: Pick<Game, "name" | "parentId"> | undefined, games: Game[]): string {
  if (!game) return "";
  const parent = game.parentId != null ? games.find((g) => g.id === game.parentId) : undefined;
  return parent ? `${parent.name} · ${game.name}` : game.name;
}

/**
 * Was die Bibliothek zeigt: keine Varianten (die stecken im übergeordneten Spiel).
 * Passt eine Variante zur Suche, erscheint stattdessen ihr übergeordnetes Spiel.
 */
export function libraryGames(games: Game[], matches: (g: Game) => boolean): Game[] {
  const byId = new Map(games.map((g) => [g.id, g]));
  const out = new Map<number, Game>();
  for (const g of games) {
    if (!matches(g)) continue;
    const shown = g.parentId != null ? byId.get(g.parentId) : g;
    if (shown) out.set(shown.id, shown);
  }
  return [...out.values()];
}

/** Cover einer Variante: eigenes, sonst das des übergeordneten Spiels. */
export function coverOf(game: Pick<Game, "coverPath" | "parentId"> | undefined, games: Game[]): string | null {
  if (!game) return null;
  return game.coverPath ?? (game.parentId != null ? (games.find((g) => g.id === game.parentId)?.coverPath ?? null) : null);
}

/** Anzahl der Varianten je Spiel. */
export function variantCounts(games: Game[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const g of games) if (g.parentId != null) m.set(g.parentId, (m.get(g.parentId) ?? 0) + 1);
  return m;
}
