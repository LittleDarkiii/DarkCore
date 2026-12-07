// Status der automatischen Spielzeit-Erfassung (welche Spiele laufen gerade?).
// Das Backend meldet Änderungen per Ereignis; danach werden Bibliothek und Statistiken aktualisiert.
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import type { TrackerStatus } from "../types";
import { useGames } from "./games";
import { toast } from "./toasts";
import { t } from "../i18n";

interface TrackerState {
  status: TrackerStatus;
  /** Wird bei jeder Änderung an den Spielzeiten erhöht → Statistik-Ansichten laden neu. */
  revision: number;
  init: () => Promise<void>;
  setEnabled: (enabled: boolean) => Promise<void>;
  /** Nach manuellen Änderungen (Eintrag hinzugefügt/gelöscht) aufrufen. */
  bump: () => void;
  /** Aktuellen Stand neu holen (z. B. nach dem Wiederherstellen des Fensters). */
  refresh: () => Promise<void>;
}

let listening = false;

export const useTracker = create<TrackerState>((set, get) => ({
  status: { enabled: true, running: [], untrackable: [] },
  revision: 0,

  init: async () => {
    if (!isTauri() || listening) return;
    listening = true;
    try {
      set({ status: await api.trackerStatus() });
    } catch {
      /* Tracker startet gerade – das Ereignis kommt gleich */
    }
    await listen<TrackerStatus>("tracker://status", (event) => {
      const before = get().status.running.map((r) => r.gameId);
      set({ status: event.payload, revision: get().revision + 1 });
      // Neu gestartete Spiele haben „zuletzt gespielt“ geändert → Bibliothek neu laden.
      const started = event.payload.running.filter((r) => !before.includes(r.gameId));
      if (started.length) void useGames.getState().load();
    });
  },

  setEnabled: async (enabled) => {
    const previous = get().status;
    set({ status: { ...previous, enabled } });
    try {
      await api.setTrackingEnabled(enabled);
      toast.info(enabled ? t("Automatische Spielzeit-Erfassung ist an") : t("Automatische Spielzeit-Erfassung ist aus"));
    } catch (e) {
      set({ status: previous });
      toast.error(errorText(e));
    }
  },

  bump: () => set({ revision: get().revision + 1 }),

  refresh: async () => {
    if (!isTauri()) return;
    try {
      set({ status: await api.trackerStatus(), revision: get().revision + 1 });
    } catch {
      /* ignorieren */
    }
  },
}));

/** Läuft dieses Spiel gerade? Gibt den Startzeitpunkt zurück. */
export const useRunningSince = (gameId: number) =>
  useTracker((s) => s.status.running.find((r) => r.gameId === gameId)?.startedAt ?? null);
