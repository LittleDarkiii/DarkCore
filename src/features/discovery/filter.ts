// Filtern und Sortieren in Game Discovery (ohne Oberfläche, testbar).
import type { CatalogEntry, StoreGame } from "../../lib/types";
import { LOCALE } from "../../lib/i18n";

/** Eine Karte: ein Spiel aus dem Shop, aus der eigenen Datenbank oder beides. */
export interface Item {
  key: string;
  name: string;
  store: StoreGame | null;
  entry: CatalogEntry | null;
  /** Warum vorgeschlagen? */
  reason?: string;
}

export type SortKey = "relevance" | "name" | "date" | "price" | "popular";

export interface Filters {
  tag: number | null;
  year: number | null;
  /** „free“, „sale“ oder Höchstpreis in ganzen Euro/Dollar … */
  price: "" | "free" | "sale" | "10" | "20" | "40";
  platform: "" | "windows" | "mac" | "linux";
  mode: "" | "single" | "multi" | "coop";
  own: "" | "owned" | "notOwned" | "wish";
  installed: "" | "yes" | "no";
  reviews: 0 | 70 | 80 | 90;
  release: "" | "released" | "upcoming";
}

export const NO_FILTERS: Filters = { tag: null, year: null, price: "", platform: "", mode: "", own: "", installed: "", reviews: 0, release: "" };

export const activeCount = (f: Filters): number => (Object.keys(NO_FILTERS) as (keyof Filters)[]).filter((k) => f[k] !== NO_FILTERS[k]).length;

export const fromStore = (g: StoreGame, entries: Map<number, CatalogEntry>, reason?: string): Item => ({
  key: `s${g.appId}`,
  name: g.name,
  store: g,
  entry: entries.get(g.appId) ?? null,
  reason,
});

export const fromEntry = (e: CatalogEntry): Item => ({ key: `c${e.id}`, name: e.name, store: e.store, entry: e });

export const releaseYear = (g: StoreGame): number | null => (g.releasedAt ? new Date(g.releasedAt * 1000).getFullYear() : null);

export const isUpcoming = (g: StoreGame, now = Date.now()): boolean => g.comingSoon || (g.releasedAt != null && g.releasedAt * 1000 > now);

/** Spiele ohne Angabe fallen heraus, sobald danach gefiltert wird – raten wäre falsch. */
export function matches(item: Item, f: Filters): boolean {
  const g = item.store;
  const e = item.entry;
  if (f.own === "owned" && !e?.owned) return false;
  if (f.own === "notOwned" && e?.owned) return false;
  if (f.own === "wish" && !e?.wish) return false;
  if (f.installed === "yes" && !e?.installed) return false;
  if (f.installed === "no" && e?.installed) return false;
  if (f.tag != null && !g?.tags.some(([id]) => id === f.tag)) return false;
  if (f.year != null && (!g || releaseYear(g) !== f.year)) return false;
  if (f.platform && !g?.[f.platform]) return false;
  if (f.mode === "single" && !g?.singleplayer) return false;
  if (f.mode === "multi" && !g?.multiplayer) return false;
  if (f.mode === "coop" && !g?.coop) return false;
  if (f.reviews && !(g?.reviews && g.reviews.percent >= f.reviews)) return false;
  if (f.release && (!g || isUpcoming(g) !== (f.release === "upcoming"))) return false;
  if (f.price) {
    if (!g) return false;
    if (f.price === "free") return g.free;
    if (f.price === "sale") return (g.price?.discount ?? 0) > 0;
    return g.free || (g.price != null && g.price.cents <= Number(f.price) * 100);
  }
  return true;
}

const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, LOCALE, { sensitivity: "base" });

/** Fehlende Angaben stehen immer am Ende. „relevance“ behält die Reihenfolge des Shops bzw. der Empfehlung. */
export function sortItems(items: Item[], sort: SortKey): Item[] {
  if (sort === "relevance") return items;
  const cost = (i: Item) => (i.store?.free ? 0 : (i.store?.price?.cents ?? Infinity));
  const num = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);
  return [...items].sort((a, b) => {
    switch (sort) {
      case "date":
        return num(-(a.store?.releasedAt ?? -Infinity), -(b.store?.releasedAt ?? -Infinity)) || byName(a, b);
      case "price":
        return num(cost(a), cost(b)) || byName(a, b);
      case "popular":
        return num(-(a.store?.reviews?.count ?? -1), -(b.store?.reviews?.count ?? -1)) || byName(a, b);
      default:
        return byName(a, b);
    }
  });
}

/** Genres, die in der Liste vorkommen, häufigste zuerst */
export function tagsIn(items: Item[], names: Record<string, string>): { id: number; name: string }[] {
  const n = new Map<number, number>();
  for (const i of items) for (const [id] of i.store?.tags ?? []) if (names[id]) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([id]) => ({ id, name: names[id]! })).sort((a, b) => a.name.localeCompare(b.name, LOCALE));
}

export const yearsIn = (items: Item[]): number[] => [...new Set(items.map((i) => (i.store ? releaseYear(i.store) : null)).filter((y): y is number => y != null))].sort((a, b) => b - a);
