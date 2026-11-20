// EINZIGE Stelle, an der das Frontend das Backend aufruft.
// Vorteil: Ändert sich ein Command, muss nur diese Datei angepasst werden.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type {
  AppInfo,
  AutoCoverReport,
  CategoryCount,
  CoverCandidate,
  CoverRef,
  Game,
  GameInput,
  GameSetting,
  Settings,
  Snapshot,
} from "./types";

/** true, wenn die Seite innerhalb der DARKCORE-App läuft (nicht im normalen Browser). */
export const isTauri = (): boolean => "__TAURI_INTERNALS__" in window;

/** Einstellung für den optionalen SteamGridDB-Schlüssel (muss zum Backend passen). */
export const SGDB_KEY_SETTING = "covers.sgdbKey";

/** Wandelt einen lokalen Dateipfad in eine Bild-URL um, die die App anzeigen darf. */
export const fileUrl = (path: string): string => convertFileSrc(path);

export const api = {
  // App & Einstellungen
  appInfo: () => invoke<AppInfo>("app_info"),
  getSettings: () => invoke<Settings>("get_settings"),
  setSetting: (key: string, value: string) => invoke<void>("set_setting", { key, value }),

  // Spielebibliothek
  listGames: () => invoke<Game[]>("list_games"),
  getGame: (id: number) => invoke<Game>("get_game", { id }),
  listCategories: () => invoke<CategoryCount[]>("list_categories"),
  createGame: (input: GameInput) => invoke<Game>("create_game", { input }),
  updateGame: (id: number, input: GameInput) => invoke<Game>("update_game", { id, input }),
  deleteGame: (id: number) => invoke<void>("delete_game", { id }),
  setGameFavorite: (id: number, favorite: boolean) => invoke<void>("set_game_favorite", { id, favorite }),
  setGameNotes: (id: number, notes: string) => invoke<void>("set_game_notes", { id, notes }),
  getGameSettings: (id: number) => invoke<GameSetting[]>("get_game_settings", { id }),
  setGameSettings: (id: number, settings: GameSetting[]) =>
    invoke<void>("set_game_settings", { id, settings }),
  launchGame: (id: number) => invoke<Game>("launch_game", { id }),
  openGameFolder: (id: number) => invoke<void>("open_game_folder", { id }),
  importCover: (source: string) => invoke<CoverRef>("import_cover", { source }),

  // Automatische Cover (Steam)
  /** Offline: Cover eines installierten Steam-Spiels aus dem Steam-Cache. */
  detectCover: (exePath: string) => invoke<CoverRef | null>("detect_cover", { exePath }),
  /** Online: Vorschläge aus dem Steam-Shop (überträgt nur den Namen). */
  findCovers: (name: string, exePath: string) => invoke<CoverCandidate[]>("find_covers", { name, exePath }),
  fetchCover: (c: CoverCandidate) =>
    invoke<CoverRef>("fetch_cover", { source: c.source, appId: c.appId, url: c.downloadUrl }),
  autoFillCovers: () => invoke<AutoCoverReport>("auto_fill_covers"),
  /** Prüft einen SteamGridDB-API-Schlüssel (wirft bei ungültigem Schlüssel). */
  testSgdbKey: (key: string) => invoke<void>("test_sgdb_key", { key }),

  // PC Monitor
  /** Neueste Hardwarewerte; null = Messung startet gerade. Hält die Messung aktiv. */
  monitorSnapshot: () => invoke<Snapshot | null>("monitor_snapshot"),
};
