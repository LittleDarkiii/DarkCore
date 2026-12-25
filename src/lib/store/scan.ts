// Automatische Spieleerkennung: Status und neue Funde, die auf eine Entscheidung warten.
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import type { NewFound, ScanStatus } from "../types";
import { useGames } from "./games";
import { toast } from "./toasts";
import { t, tp } from "../i18n";

export const scanKey = (f: NewFound): [string, string] => [f.game.source, f.game.externalId];

interface ScanState {
  status: ScanStatus | null;
  found: NewFound[];
  init: () => Promise<void>;
  load: () => Promise<void>;
  scanNow: () => Promise<void>;
  accept: (items: NewFound[]) => Promise<void>;
  ignore: (items: NewFound[], ignored: boolean) => Promise<void>;
}

let listening = false;

export const useScan = create<ScanState>((set, get) => ({
  status: null,
  found: [],

  init: async () => {
    if (!isTauri() || listening) return;
    listening = true;
    await get().load();
    await listen("scan://changed", () => {
      void get().load();
      void useGames.getState().load();
    });
  },

  load: async () => {
    if (!isTauri()) return;
    try {
      const [status, found] = await Promise.all([api.scanStatus(), api.scanFound()]);
      set({ status, found });
    } catch (e) {
      toast.error(errorText(e));
    }
  },

  scanNow: async () => {
    const before = get().status;
    if (before) set({ status: { ...before, running: true } });
    try {
      const r = await api.scanNow();
      await Promise.all([get().load(), useGames.getState().load()]);
      if (r.added.length + r.waiting.length > 0) toast.success(tp(r.added.length + r.waiting.length, "{n} neues Spiel entdeckt", "{n} neue Spiele entdeckt"));
      else toast.info(t("Keine neuen Spiele gefunden"));
    } catch (e) {
      if (before) set({ status: before });
      toast.error(errorText(e));
    }
  },

  accept: async (items) => {
    try {
      const n = await api.scanAccept(items.map(scanKey));
      toast.success(tp(n, "{n} Spiel hinzugefügt", "{n} Spiele hinzugefügt"));
      await Promise.all([get().load(), useGames.getState().load()]);
    } catch (e) {
      toast.error(errorText(e));
    }
  },

  ignore: async (items, ignored) => {
    try {
      await api.scanIgnore(items.map(scanKey), ignored);
      await get().load();
    } catch (e) {
      toast.error(errorText(e));
    }
  },
}));
