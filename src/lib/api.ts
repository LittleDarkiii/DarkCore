// EINZIGE Stelle, an der das Frontend das Backend aufruft.
// Vorteil: Ändert sich ein Command, muss nur diese Datei angepasst werden.
import { invoke } from "@tauri-apps/api/core";
import type { AppInfo, Settings } from "./types";

/** true, wenn die Seite innerhalb der DARKCORE-App läuft (nicht im normalen Browser). */
export const isTauri = (): boolean => "__TAURI_INTERNALS__" in window;

export const api = {
  appInfo: () => invoke<AppInfo>("app_info"),
  getSettings: () => invoke<Settings>("get_settings"),
  setSetting: (key: string, value: string) => invoke<void>("set_setting", { key, value }),
};
