// Update-Speicher: prüft auf neue DARKCORE-Versionen und installiert sie auf Wunsch.
// Quelle ist die signierte „latest.json“ im öffentlichen Release-Repository (siehe docs/UPDATES.md).
// Tauri prüft die digitale Signatur jedes Updates – ein manipuliertes Update wird abgelehnt.
import { create } from "zustand";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { api, isTauri } from "../api";
import { errorText } from "../format";
import { t } from "../i18n";

export type UpdateStatus = "idle" | "checking" | "none" | "available" | "backup" | "downloading" | "installing" | "error";

const BUSY: UpdateStatus[] = ["checking", "backup", "downloading", "installing"];
export const isBusy = (s: UpdateStatus): boolean => BUSY.includes(s);

/** Wie oft DARKCORE im laufenden Betrieb erneut nach Updates sucht. */
export const UPDATE_RECHECK_MS = 6 * 60 * 60 * 1000;
/** So oft wird geprüft, ob die Wartezeit um ist (die eigentliche Anfrage kommt nur alle 6 h). */
export const UPDATE_RECHECK_TICK_MS = 30 * 60 * 1000;

/**
 * Soll jetzt erneut gesucht werden? Nur wenn die letzte Suche lange genug her ist und gerade nichts läuft.
 * Ist schon ein Update gefunden, wird nicht erneut gefragt (der Hinweis bleibt einfach stehen).
 */
export function shouldRecheckUpdates(status: UpdateStatus, lastChecked: number | null, now: number): boolean {
  if (lastChecked === null || isBusy(status) || status === "available") return false;
  return now - lastChecked >= UPDATE_RECHECK_MS;
}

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
  if (/signature/i.test(text)) return t("Die Signatur des Updates ist ungültig. Aus Sicherheitsgründen wurde nichts installiert.");
  if (/404|not found/i.test(text)) return t("Es wurde noch keine Version veröffentlicht.");
  if (/network|dns|connect|timed? ?out|request|resolve/i.test(text)) return t("Keine Verbindung zum Update-Server. Bitte Internetverbindung prüfen.");
  return text;
}
