// Update-Speicher: prüft auf neue DARKCORE-Versionen und installiert sie auf Wunsch.
// Quelle ist die signierte „latest.json“ im öffentlichen Release-Repository (siehe docs/UPDATES.md).
// Tauri prüft die digitale Signatur jedes Updates – ein manipuliertes Update wird abgelehnt.
import { create } from "zustand";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { api, isTauri } from "../api";
import { errorText } from "../format";

export type UpdateStatus = "idle" | "checking" | "none" | "available" | "backup" | "downloading" | "installing" | "error";

const BUSY: UpdateStatus[] = ["checking", "backup", "downloading", "installing"];
export const isBusy = (s: UpdateStatus): boolean => BUSY.includes(s);

interface UpdateState {
  status: UpdateStatus;
  update: Update | null;
  /** Heruntergeladene / gesamte Bytes (gesamt ist 0, wenn der Server keine Größe meldet). */
  progress: { done: number; total: number };
  error: string | null;
  lastChecked: number | null;
  /** Hinweis-Leiste für diese Sitzung ausgeblendet. */
  dismissed: boolean;
  checkNow: () => Promise<void>;
  install: () => Promise<void>;
  dismiss: () => void;
}

export const useUpdates = create<UpdateState>((setState, get) => ({
  status: "idle",
  update: null,
  progress: { done: 0, total: 0 },
  error: null,
  lastChecked: null,
  dismissed: false,

  checkNow: async () => {
    if (!isTauri() || isBusy(get().status)) return;
    setState({ status: "checking", error: null });
    try {
      const update = await check({ timeout: 15000 });
      setState({ update, status: update ? "available" : "none", lastChecked: Date.now() });
    } catch (e) {
      setState({ status: "error", error: friendlyUpdateError(e), lastChecked: Date.now() });
    }
  },

  install: async () => {
    const { update } = get();
    if (!update || isBusy(get().status)) return;
    try {
      // 1. Sicherheitskopie der Daten – falls beim Update etwas schiefgeht.
      setState({ status: "backup", error: null });
      await api.createBackup("update");
      // 2. Herunterladen (Signatur wird automatisch geprüft) und installieren.
      setState({ status: "downloading", progress: { done: 0, total: 0 } });
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") setState({ progress: { done: 0, total: event.data.contentLength ?? 0 } });
        else if (event.event === "Progress") {
          const p = get().progress;
          setState({ progress: { ...p, done: p.done + event.data.chunkLength } });
        } else if (event.event === "Finished") setState({ status: "installing" });
      });
      // 3. Neu starten (unter Windows beendet der Installer DARKCORE meist schon selbst).
      await relaunch();
    } catch (e) {
      setState({ status: "available", error: friendlyUpdateError(e) });
    }
  },

  dismiss: () => setState({ dismissed: true }),
}));

/** Fehlermeldungen des Updaters für Anfänger verständlich machen. */
export function friendlyUpdateError(e: unknown): string {
  const text = errorText(e);
  if (/signature/i.test(text)) return "Die Signatur des Updates ist ungültig. Aus Sicherheitsgründen wurde nichts installiert.";
  if (/404|not found/i.test(text)) return "Es wurde noch keine Version veröffentlicht.";
  if (/network|dns|connect|timed? ?out|request|resolve/i.test(text)) return "Keine Verbindung zum Update-Server. Bitte Internetverbindung prüfen.";
  return text;
}
