// Gemeinsame Spiele-Datenbank: eigene Spiele, Wunschliste, Bewertungen – alles, was Game Discovery über Spiele weiß.
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import type { CatalogChange, CatalogEntry, StoreGame } from "../types";
import { toast } from "./toasts";

interface CatalogState {
  entries: CatalogEntry[];
  loaded: boolean;
  tags: Record<string, string>;
  init: () => Promise<void>;
  load: () => Promise<void>;
  loadTags: () => Promise<void>;
  /** Eigene Angaben ändern – an einem vorhandenen Eintrag oder an einem Spiel aus dem Shop. */
  change: (what: CatalogEntry | StoreGame, change: CatalogChange) => Promise<boolean>;
}

let listening = false;

const isEntry = (x: CatalogEntry | StoreGame): x is CatalogEntry => "storeIds" in x;

export const useCatalog = create<CatalogState>((set, get) => ({
  entries: [],
  loaded: false,
  tags: {},

  init: async () => {
    if (!isTauri() || listening) return;
    listening = true;
    // Erst laden, wenn eine Seite die Daten braucht; danach aktuell halten
    const refresh = () => get().loaded && void get().load();
    await listen("catalog://changed", refresh);
    await listen("scan://changed", refresh);
  },

  load: async () => {
    if (!isTauri()) return set({ loaded: true });
    try {
      set({ entries: await api.catalogList(), loaded: true });
    } catch (e) {
      set({ loaded: true });
      toast.error(errorText(e));
    }
  },

  loadTags: async () => {
    if (!isTauri() || Object.keys(get().tags).length) return;
    try {
      set({ tags: await api.discoverTags() });
    } catch {
      // Ohne Internet fehlen nur die Genre-Namen
    }
  },

  change: async (what, change) => {
    try {
      const entries = isEntry(what) ? await api.catalogChange(what.id, null, change) : await api.catalogChange(null, what, change);
      set({ entries });
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    }
  },
}));

/** Steam-ID → Eintrag */
export function byAppId(entries: CatalogEntry[]): Map<number, CatalogEntry> {
  const map = new Map<number, CatalogEntry>();
  for (const e of entries) {
    const id = e.store?.appId ?? Number(e.storeIds.steam);
    if (id) map.set(id, e);
  }
  return map;
}
