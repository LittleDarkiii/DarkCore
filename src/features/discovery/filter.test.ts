import { describe, expect, it } from "vitest";
import type { CatalogEntry, StoreGame } from "../../lib/types";
import { activeCount, fromEntry, fromStore, matches, NO_FILTERS, sortItems, tagsIn, yearsIn, type Item } from "./filter";

const game = (p: Partial<StoreGame>): StoreGame => ({
  appId: 1, name: "A", nameAlt: "", description: "", developers: [], publishers: [], releasedAt: 1_600_000_000, comingSoon: false, releaseText: "",
  windows: true, mac: false, linux: false, singleplayer: true, multiplayer: false, coop: false, tags: [[19, 10]], reviews: null, free: false, price: null,
  cover: null, hero: null, header: null, adult: false, fetchedAt: 0, ...p,
});
const entry = (p: Partial<CatalogEntry>): CatalogEntry => ({
  id: 1, name: "A", store: null, storeIds: {}, gameIds: [], owned: false, installed: false, favorite: false, rating: null, hidden: false, wish: null,
  playtimeSecs: 0, lastPlayedAt: null, ...p,
});
const item = (p: Partial<StoreGame>, e: CatalogEntry | null = null): Item => ({ key: "x", name: p.name ?? "A", store: game(p), entry: e });
const price = (cents: number, discount = 0) => ({ cents, text: "", originalText: "", discount });

describe("Filter", () => {
  it("fehlende Angaben fallen heraus, sobald danach gefiltert wird", () => {
    const bare = fromEntry(entry({ owned: true }));
    expect(matches(bare, NO_FILTERS)).toBe(true);
    for (const f of [{ tag: 19 }, { year: 2020 }, { price: "10" }, { platform: "windows" }, { mode: "single" }, { reviews: 80 }, { release: "released" }] as const) {
      expect(matches(bare, { ...NO_FILTERS, ...f }), JSON.stringify(f)).toBe(false);
    }
  });

  it("Preis", () => {
    const f = (p: "free" | "sale" | "10") => ({ ...NO_FILTERS, price: p });
    expect(matches(item({ price: price(1000) }), f("10"))).toBe(true);
    expect(matches(item({ price: price(1001) }), f("10"))).toBe(false);
    expect(matches(item({ free: true }), f("10"))).toBe(true);
    expect(matches(item({ price: null }), f("10"))).toBe(false);
    expect(matches(item({ price: price(500, 50) }), f("sale"))).toBe(true);
    expect(matches(item({ price: price(500) }), f("free"))).toBe(false);
  });

  it("Besitz, Installation und Wunschliste", () => {
    const mine = item({}, entry({ owned: true, installed: true }));
    const wish = item({}, entry({ wish: { addedAt: "", priority: 2, note: "" } }));
    const strange = item({});
    const keep = (f: object) => [mine, wish, strange].map((i) => matches(i, { ...NO_FILTERS, ...f }));
    expect(keep({ own: "owned" })).toEqual([true, false, false]);
    expect(keep({ own: "notOwned" })).toEqual([false, true, true]);
    expect(keep({ own: "wish" })).toEqual([false, true, false]);
    expect(keep({ installed: "yes" })).toEqual([true, false, false]);
  });

  it("zählt aktive Filter", () => {
    expect(activeCount(NO_FILTERS)).toBe(0);
    expect(activeCount({ ...NO_FILTERS, tag: 19, reviews: 80 })).toBe(2);
  });
});

describe("Sortierung", () => {
  const a = item({ name: "Alpha", releasedAt: null, price: null });
  const b = item({ name: "Beta", releasedAt: 200, price: price(500), reviews: { percent: 90, count: 5, label: "" } });
  const c = item({ name: "Ceta", releasedAt: 300, free: true, reviews: { percent: 90, count: 50, label: "" } });
  const names = (l: Item[]) => l.map((i) => i.name);
  it("Unbekanntes steht am Ende", () => {
    expect(names(sortItems([a, b, c], "date"))).toEqual(["Ceta", "Beta", "Alpha"]);
    expect(names(sortItems([a, b, c], "price"))).toEqual(["Ceta", "Beta", "Alpha"]);
    expect(names(sortItems([a, b, c], "popular"))).toEqual(["Ceta", "Beta", "Alpha"]);
    expect(names(sortItems([c, b, a], "name"))).toEqual(["Alpha", "Beta", "Ceta"]);
    expect(names(sortItems([c, a, b], "relevance"))).toEqual(["Ceta", "Alpha", "Beta"]);
  });
});

it("Auswahllisten zeigen nur, was vorkommt", () => {
  const list = [item({ tags: [[19, 1], [99, 1]] }), item({ tags: [[21, 1]], releasedAt: null })];
  expect(tagsIn(list, { 19: "Action", 21: "Abenteuer", 5: "Sport" })).toEqual([{ id: 21, name: "Abenteuer" }, { id: 19, name: "Action" }]);
  expect(yearsIn(list)).toEqual([2020]);
});

it("Shop-Spiele finden ihren Eintrag in der Datenbank", () => {
  const e = entry({ id: 7 });
  expect(fromStore(game({ appId: 5 }), new Map([[5, e]])).entry).toBe(e);
  expect(fromStore(game({ appId: 6 }), new Map([[5, e]])).entry).toBeNull();
});
