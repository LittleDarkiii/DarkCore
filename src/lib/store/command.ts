// COMMAND-Speicher: Aktionen, laufende Ausführungen und Verlauf.
// Ausgeführt wird im Backend – hier wird nur angezeigt und angestoßen.
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import type { ActiveRun, CommandAction, CommandActionInput, CommandRun, CommandTriggerInput, RunStatus } from "../types";
import { toast } from "./toasts";
import { t } from "../i18n";

interface CommandState {
  loaded: boolean;
  actions: CommandAction[];
  active: ActiveRun[];
  runs: CommandRun[];
  /** Ergebnis der letzten Ausführung je Aktion (für Karten und Widget) */
  lastStatus: Record<number, { status: RunStatus; at: string }>;
  init: () => Promise<void>;
  load: () => Promise<void>;
  loadRuns: () => Promise<void>;
  save: (id: number | null, input: CommandActionInput, triggers: CommandTriggerInput[]) => Promise<CommandAction>;
  remove: (id: number) => Promise<void>;
  setEnabled: (id: number, enabled: boolean) => Promise<void>;
  run: (id: number) => Promise<void>;
  cancel: (runId: number) => Promise<void>;
  clearRuns: () => Promise<void>;
}

let listening = false;

function lastStatusOf(runs: CommandRun[]): CommandState["lastStatus"] {
  const map: CommandState["lastStatus"] = {};
  // Neueste zuerst → der erste Treffer je Aktion ist der letzte Lauf
  for (const r of runs) {
    if (r.actionId !== null && !(r.actionId in map) && r.status !== "running") {
      map[r.actionId] = { status: r.status, at: r.finishedAt ?? r.startedAt };
    }
  }
  return map;
}

export const STATUS_TEXT: Record<RunStatus, string> = {
  running: t("Läuft"),
  ok: t("Erfolgreich"),
  partial: t("Mit Fehlern"),
  failed: t("Fehlgeschlagen"),
};

export const useCommand = create<CommandState>((set, get) => ({
  loaded: false,
  actions: [],
  active: [],
  runs: [],
  lastStatus: {},

  init: async () => {
    if (!isTauri()) {
      set({ loaded: true });
      return;
    }
    if (!listening) {
      listening = true;
      await listen<ActiveRun>("command://progress", (e) => {
        const others = get().active.filter((r) => r.runId !== e.payload.runId);
        set({ active: [...others, e.payload].sort((a, b) => a.runId - b.runId) });
      });
      await listen<{ runId: number; actionName: string; status: RunStatus }>("command://finished", (e) => {
        set({ active: get().active.filter((r) => r.runId !== e.payload.runId) });
        void get().load();
        void get().loadRuns();
      });
    }
    await Promise.all([get().load(), get().loadRuns()]);
  },

  load: async () => {
    if (!isTauri()) return;
    try {
      const [actions, active] = await Promise.all([api.commandListActions(), api.commandActiveRuns()]);
      set({ actions, active, loaded: true });
    } catch (e) {
      set({ loaded: true });
      toast.error(errorText(e));
    }
  },

  loadRuns: async () => {
    if (!isTauri()) return;
    try {
      const runs = await api.commandListRuns(undefined, 500);
      set({ runs, lastStatus: lastStatusOf(runs) });
    } catch {
      /* Verlauf ist nicht kritisch */
    }
  },

  save: async (id, input, triggers) => {
    const saved =
      id === null ? await api.commandCreateAction(input, triggers) : await api.commandUpdateAction(id, input, triggers);
    await get().load();
    return saved;
  },

  remove: async (id) => {
    await api.commandDeleteAction(id);
    await get().load();
  },

  setEnabled: async (id, enabled) => {
    try {
      const updated = await api.commandSetActionEnabled(id, enabled);
      set({ actions: get().actions.map((a) => (a.id === id ? updated : a)) });
    } catch (e) {
      toast.error(errorText(e));
    }
  },

  run: async (id) => {
    try {
      await api.commandRunAction(id);
      set({ active: await api.commandActiveRuns() });
    } catch (e) {
      toast.error(errorText(e));
    }
  },

  cancel: async (runId) => {
    try {
      await api.commandCancelRun(runId);
    } catch (e) {
      toast.error(errorText(e));
    }
  },

  clearRuns: async () => {
    try {
      await api.commandClearRuns();
      await get().loadRuns();
    } catch (e) {
      toast.error(errorText(e));
    }
  },
}));
