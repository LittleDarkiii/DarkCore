// Globaler Einstellungs-Speicher (Zustand).
// Lädt alle Einstellungen einmal beim Start und hält sie für alle Seiten bereit.
// Änderungen werden sofort in die Datenbank geschrieben.
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import type { Settings } from "../types";

interface SettingsState {
  loaded: boolean;
  /** false = Browser-Vorschau ohne Backend (nur für die Entwicklung). */
  connected: boolean;
  error: string | null;
  values: Settings;
  load: () => Promise<void>;
  set: (key: string, value: string) => Promise<void>;
}

let listening = false;

export const useSettings = create<SettingsState>((setState, get) => ({
  loaded: false,
  connected: false,
  error: null,
  values: {},

  load: async () => {
    if (!isTauri()) {
      setState({ loaded: true, connected: false });
      return;
    }
    try {
      const values = await api.getSettings();
      setState({ loaded: true, connected: true, values, error: null });
      // Änderungen aus anderen Fenstern (Hauptfenster ↔ Mini-Modus) sofort übernehmen
      if (!listening) {
        listening = true;
        void listen<[string, string]>("settings://changed", ({ payload: [key, value] }) => {
          if (get().values[key] !== value) setState({ values: { ...get().values, [key]: value } });
        });
      }
    } catch (e) {
      setState({ loaded: true, connected: false, error: String(e) });
    }
  },

  set: async (key, value) => {
    const previous = get().values;
    // Sofort anzeigen („optimistisch“), bei Fehler zurückrollen.
    setState({ values: { ...previous, [key]: value } });
    if (!get().connected) return;
    try {
      await api.setSetting(key, value);
    } catch (e) {
      setState({ values: previous, error: String(e) });
    }
  },
}));

/** Bequemer Zugriff auf eine einzelne Einstellung mit Standardwert. */
export function useSetting(key: string, fallback = ""): string {
  return useSettings((s) => s.values[key] ?? fallback);
}
