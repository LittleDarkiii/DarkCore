// EINZIGE Stelle, an der das Frontend das Backend aufruft.
// Vorteil: Ändert sich ein Command, muss nur diese Datei angepasst werden.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type {
  FeedbackInput,
  BacklogStatus,
  ScreenshotGame,
  WeekRecap,
  GameRecap,
  Achievement,
  CoreDna,
  DemoCheck,
  RankState,
  QuizState,
  ActiveRun,
  AppInfo,
  CommandAction,
  CommandActionInput,
  CommandRun,
  CommandTriggerInput,
  AutoCoverReport,
  BackupInfo,
  BackupManifest,
  CategoryCount,
  DbInfo,
  CoverCandidate,
  CoverRef,
  FoundGame,
  Game,
  GameInput,
  GamePerf,
  GameSetting,
  LauncherInfo,
  ModuleId,
  NotificationEntry,
  ModuleState,
  Note,
  PerfHistory,
  PerfInfo,
  PerfRange,
  SavedLayout,
  PlaySession,
  ProcessInfo,
  Project,
  ProjectDetail,
  ProjectInput,
  ProjectResource,
  ProjectSummary,
  ProjectTask,
  ResourceKind,
  TaskInput,
  TaskStatus,
  Screenshot,
  ScreenshotSource,
  Settings,
  Shortcut,
  ShortcutInput,
  Snapshot,
  Stats,
  TimerInfo,
  TrackerStatus,
  WatchdogRules,
  CustomFont,
  KillReport,
  Breakdown,
  MusicStats,
  NowPlaying,
  Milestone,
  ProjectLabel,
  MusicStreak,
  RecentPlay,
  BrowseInput,
  BrowsePage,
  CatalogChange,
  CatalogEntry,
  DiscoverExtras,
  DiscoverSection,
  ModBackupAction,
  ModBackups,
  ModHit,
  ModPreview,
  ModProfileAction,
  ModProfileImport,
  ModTargetInfo,
  ModUpdates,
  ModsView,
  NewFound,
  ScanReport,
  ScanStatus,
  SectionKind,
  StoreGame,
} from "./types";

/** true, wenn die Seite innerhalb der DARKCORE-App läuft (nicht im normalen Browser). */
export const isTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Einstellung für den optionalen SteamGridDB-Schlüssel (muss zum Backend passen). */
export const SGDB_KEY_SETTING = "covers.sgdbKey";
/** „0“ = DARKCORE-Cover-Dienst aus (Standard: an). */
export const COVER_SERVICE_SETTING = "covers.service";
/** „0“ = beim Hinzufügen kein Cover automatisch laden (Standard: an). */
export const COVER_AUTO_SETTING = "covers.autoOnAdd";

/** Wandelt einen lokalen Dateipfad in eine Bild-URL um, die die App anzeigen darf. */
export const fileUrl = (path: string): string => convertFileSrc(path);
/** Adresse eines Covers. Eigener Kanal „dccover“, der nur Dateien aus dem Cover-Ordner ausliefert. */
export const coverUrl = (path: string): string => convertFileSrc(path.split(/[\\/]/).pop() ?? "", "dccover");

/** Bild aus einem Spiele-Shop. DARKCORE lädt es selbst, prüft den Server und merkt es sich. */
export const artUrl = (url: string): string => convertFileSrc(url, "dcart");

export const api = {
  // App & Einstellungen
  appInfo: () => invoke<AppInfo>("app_info"),
  openPartner: (id: string) => invoke<void>("open_partner", { id }),
  openDiscord: () => invoke<void>("open_discord"),
  // Fenster: Mini-Modus und Hauptfenster
  /** Seite, die beim Start verlangt wurde (z. B. per Startbefehl) – nur einmal abholbar */
  takePendingRoute: () => invoke<string | null>("take_pending_route"),
  miniToggle: () => invoke<boolean>("mini_toggle"),
  miniClose: () => invoke<void>("mini_close"),
  miniIsOpen: () => invoke<boolean>("mini_is_open"),
  showMainWindow: () => invoke<void>("show_main_window"),
  getSettings: () => invoke<Settings>("get_settings"),
  setSetting: (key: string, value: string) => invoke<void>("set_setting", { key, value }),

  // Module (nur hierüber schalten – das Backend startet/stoppt dabei die Dienste)
  listModules: () => invoke<ModuleState[]>("list_modules"),
  setModuleEnabled: (id: ModuleId, enabled: boolean) => invoke<ModuleState[]>("set_module_enabled", { id, enabled }),

  // COMMAND
  commandListActions: () => invoke<CommandAction[]>("command_list_actions"),
  commandCreateAction: (input: CommandActionInput, triggers: CommandTriggerInput[]) =>
    invoke<CommandAction>("command_create_action", { input, triggers }),
  commandUpdateAction: (id: number, input: CommandActionInput, triggers: CommandTriggerInput[]) =>
    invoke<CommandAction>("command_update_action", { id, input, triggers }),
  commandSetActionEnabled: (id: number, enabled: boolean) =>
    invoke<CommandAction>("command_set_action_enabled", { id, enabled }),
  commandDeleteAction: (id: number) => invoke<void>("command_delete_action", { id }),
  commandRunAction: (id: number) => invoke<number>("command_run_action", { id }),
  commandCancelRun: (runId: number) => invoke<void>("command_cancel_run", { runId }),
  commandActiveRuns: () => invoke<ActiveRun[]>("command_active_runs"),
  commandListRuns: (actionId?: number, limit = 100) =>
    invoke<CommandRun[]>("command_list_runs", { actionId: actionId ?? null, limit }),
  commandClearRuns: () => invoke<number>("command_clear_runs"),

  // Gaming Project Manager
  projectsList: () => invoke<ProjectSummary[]>("projects_list"),
  projectsForGame: (gameId: number) => invoke<ProjectSummary[]>("projects_for_game", { gameId }),
  projectGet: (id: number) => invoke<ProjectDetail>("project_get", { id }),
  projectCreate: (input: ProjectInput) => invoke<Project>("project_create", { input }),
  projectUpdate: (id: number, input: ProjectInput) => invoke<Project>("project_update", { id, input }),
  projectSetNotes: (id: number, notes: string) => invoke<void>("project_set_notes", { id, notes }),
  projectDelete: (id: number) => invoke<void>("project_delete", { id }),
  projectOpen: (id: number) => invoke<number>("project_open", { id }),
  projectSetArchived: (id: number, archived: boolean) => invoke<Project>("project_set_archived", { id, archived }),
  milestoneCreate: (projectId: number, input: { title: string; dueDate: string | null; done?: boolean }) =>
    invoke<Milestone>("milestone_create", { projectId, input }),
  milestoneUpdate: (id: number, input: { title: string; dueDate: string | null; done: boolean }) =>
    invoke<Milestone>("milestone_update", { id, input }),
  milestoneDelete: (id: number) => invoke<void>("milestone_delete", { id }),
  labelCreate: (projectId: number, input: { name: string; color: string }) => invoke<ProjectLabel>("label_create", { projectId, input }),
  labelUpdate: (id: number, input: { name: string; color: string }) => invoke<ProjectLabel>("label_update", { id, input }),
  labelDelete: (id: number) => invoke<void>("label_delete", { id }),
  taskCreate: (projectId: number, input: TaskInput) => invoke<ProjectTask>("task_create", { projectId, input }),
  taskUpdate: (id: number, input: TaskInput) => invoke<ProjectTask>("task_update", { id, input }),
  taskArrange: (projectId: number, status: TaskStatus, ids: number[]) =>
    invoke<ProjectTask[]>("task_arrange", { projectId, status, ids }),
  taskDelete: (id: number) => invoke<void>("task_delete", { id }),
  resourceAdd: (projectId: number, input: { kind: ResourceKind; label: string; target: string }) =>
    invoke<ProjectResource>("resource_add", { projectId, input }),
  resourceDelete: (id: number) => invoke<void>("resource_delete", { id }),
  resourceOpen: (id: number) => invoke<void>("resource_open", { id }),
  projectOpenLink: (url: string) => invoke<void>("project_open_link", { url }),

  // Systemwächter & Mitteilungsverlauf
  watchdogGetRules: () => invoke<WatchdogRules>("watchdog_get_rules"),
  watchdogSetRules: (rules: WatchdogRules) => invoke<WatchdogRules>("watchdog_set_rules", { rules }),
  listNotifications: (category?: string, limit = 100) =>
    invoke<NotificationEntry[]>("list_notifications", { category: category ?? null, limit }),
  clearNotifications: () => invoke<number>("clear_notifications"),

  // Spielebibliothek
  listGames: () => invoke<Game[]>("list_games"),
  getGame: (id: number) => invoke<Game>("get_game", { id }),
  listCategories: () => invoke<CategoryCount[]>("list_categories"),
  createGame: (input: GameInput) => invoke<Game>("create_game", { input }),
  updateGame: (id: number, input: GameInput) => invoke<Game>("update_game", { id, input }),
  deleteGame: (id: number) => invoke<void>("delete_game", { id }),
  setGameFavorite: (id: number, favorite: boolean) => invoke<void>("set_game_favorite", { id, favorite }),
  setGameNotes: (id: number, notes: string) => invoke<void>("set_game_notes", { id, notes }),
  setGameTracking: (id: number, track: boolean, deleteSessions: boolean) =>
    invoke<number>("set_game_tracking", { id, track, deleteSessions }),
  setGameBacklog: (id: number, status: BacklogStatus | null, progress: number | null) =>
    invoke<void>("set_game_backlog", { id, status, progress }),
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
  autoCoverGame: (id: number) => invoke<Game | null>("auto_cover_game", { id }),
  /** Prüft einen SteamGridDB-API-Schlüssel (wirft bei ungültigem Schlüssel). */
  testSgdbKey: (key: string) => invoke<void>("test_sgdb_key", { key }),

  // Spielzeit & Statistiken
  getStats: (gameId?: number) => invoke<Stats>("get_stats", { gameId: gameId ?? null }),
  statsBreakdown: (from: string, to: string) => invoke<Breakdown>("stats_breakdown", { from, to }),
  musicNow: () => invoke<NowPlaying | null>("music_now"),
  musicStats: (from: string, to: string, gameId?: number) => invoke<MusicStats>("music_stats", { from, to, gameId: gameId ?? null }),
  musicControl: (action: "prev" | "toggle" | "next") => invoke<void>("music_control", { action }),
  /** Feedback an die Website schicken (nur auf Klick, siehe FeedbackCard) */
  sendFeedback: (input: FeedbackInput) => invoke<void>("send_feedback", { input }),
  musicStreak: () => invoke<MusicStreak>("music_streak"),
  listAchievements: () => invoke<Achievement[]>("list_achievements"),
  /** Nur lesen, schaltet nichts frei (Mini-Modus) */
  pinnedAchievements: (ids: string[]) => invoke<Achievement[]>("pinned_achievements", { ids }),
  markAchievementsSeen: (ids: string[]) => invoke<void>("mark_achievements_seen", { ids }),
  recomputeAchievements: () => invoke<Achievement[]>("recompute_achievements"),
  getRank: () => invoke<RankState>("get_rank"),
  markRankSeen: () => invoke<void>("mark_rank_seen"),
  getCore: () => invoke<CoreDna>("get_core"),
  /** Bereich geöffnet (für die DARKCORE-Erfolge, bleibt auf dem PC) */
  recordUse: (area: string) => invoke<void>("record_use", { area }),
  setGamePerfect: (id: number, on: boolean) => invoke<void>("set_game_perfect", { id, on }),
  demoCheck: () => invoke<DemoCheck[]>("demo_check"),
  demoRun: (id: string) => invoke<string[]>("demo_run", { id }),
  demoGameEnded: () => invoke<void>("demo_game_ended"),
  demoRestore: () => invoke<void>("demo_restore"),
  quizState: () => invoke<QuizState>("quiz_state"),
  quizSeen: (questionId: string) => invoke<void>("quiz_seen", { questionId }),
  quizFinish: (quiz: string, score: number, total: number) => invoke<void>("quiz_finish", { quiz, score, total }),
  gamesRecap: (weekStart?: string) => invoke<GameRecap>("games_recap", { weekStart: weekStart ?? null }),
  musicRecap: (weekStart?: string) => invoke<WeekRecap>("music_recap", { weekStart: weekStart ?? null }),
  savePng: (path: string, bytes: number[]) => invoke<void>("save_png", { path, bytes }),
  musicRecent: (limit: number, beforeId: number | null, query: string) => invoke<RecentPlay[]>("music_recent", { limit, beforeId, query }),
  musicArtistImages: (artists: string[]) => invoke<{ artist: string; image: string | null }[]>("music_artist_images", { artists }),
  listSessions: (gameId?: number, limit = 50, offset = 0) =>
    invoke<PlaySession[]>("list_sessions", { gameId: gameId ?? null, limit, offset }),
  addManualSession: (gameId: number, startedAt: string, durationMinutes: number, note: string) =>
    invoke<number>("add_manual_session", { gameId, startedAt, durationMinutes, note }),
  deleteSession: (id: number) => invoke<void>("delete_session", { id }),
  trackerStatus: () => invoke<TrackerStatus>("tracker_status"),
  setTrackingEnabled: (enabled: boolean) => invoke<void>("set_tracking_enabled", { enabled }),

  // Launcher & Spiele-Scanner
  listLaunchers: () => invoke<LauncherInfo[]>("list_launchers"),
  launchLauncher: (id: string) => invoke<void>("launch_launcher", { id }),
  openLauncherFolder: (id: string) => invoke<void>("open_launcher_folder", { id }),
  setLauncherPath: (id: string, path: string | null) => invoke<void>("set_launcher_path", { id, path }),
  scanGames: () => invoke<FoundGame[]>("scan_games"),
  getScanFolders: () => invoke<string[]>("get_scan_folders"),
  listSystemFonts: () => invoke<string[]>("list_system_fonts"),
  listCustomFonts: () => invoke<CustomFont[]>("list_custom_fonts"),
  importFont: (source: string) => invoke<string>("import_font", { source }),
  readCustomFont: (file: string) => invoke<ArrayBuffer>("read_custom_font", { file }),
  deleteCustomFont: (file: string) => invoke<void>("delete_custom_font", { file }),
  setScanFolders: (folders: string[]) => invoke<string[]>("set_scan_folders", { folders }),
  importGames: (games: FoundGame[]) => invoke<number>("import_games", { games }),

  // Automatische Spieleerkennung (Schlüssel = [Quelle, ID])
  scanStatus: () => invoke<ScanStatus>("scan_status"),
  scanNow: () => invoke<ScanReport>("scan_now"),
  scanFound: () => invoke<NewFound[]>("scan_found"),
  scanAccept: (keys: [string, string][]) => invoke<number>("scan_accept", { keys }),
  scanIgnore: (keys: [string, string][], ignored: boolean) => invoke<void>("scan_ignore", { keys, ignored }),

  // Gemeinsame Spiele-Datenbank und Game Discovery
  catalogList: () => invoke<CatalogEntry[]>("catalog_list"),
  catalogEnrich: () => invoke<number>("catalog_enrich"),
  catalogChange: (id: number | null, game: StoreGame | null, change: CatalogChange) => invoke<CatalogEntry[]>("catalog_change", { id, game, change }),
  discoverSection: (kind: SectionKind) => invoke<DiscoverSection>("discover_section", { kind }),
  discoverTags: () => invoke<Record<string, string>>("discover_tags"),
  discoverBrowse: (input: BrowseInput) => invoke<BrowsePage>("discover_browse", { input }),
  discoverGame: (appId: number) => invoke<StoreGame>("discover_game", { appId }),
  discoverExtras: (name: string, appId: number | null) => invoke<DiscoverExtras>("discover_extras", { name, appId }),
  discoverOpen: (url: string) => invoke<void>("discover_open", { url }),

  // Mod Manager
  modsTargets: () => invoke<ModTargetInfo[]>("mods_targets"),
  modsView: (key: string) => invoke<ModsView>("mods_view", { key }),
  modsToggle: (key: string, files: string[], on: boolean) => invoke<ModsView>("mods_toggle", { key, files, on }),
  modsRemove: (key: string, files: string[]) => invoke<ModsView>("mods_remove", { key, files }),
  modsInspect: (key: string, paths: string[]) => invoke<ModPreview>("mods_inspect", { key, paths }),
  modsCommit: (key: string, id: string, files: string[]) => invoke<ModsView>("mods_commit", { key, id, files }),
  modsCancel: (id: string) => invoke<void>("mods_cancel", { id }),
  modsSetCustom: (gameId: number, dir: string | null) => invoke<void>("mods_set_custom", { gameId, dir }),
  /** key = Mod-Ordner eines Spiels oder „backups“ */
  modsOpenFolder: (key: string) => invoke<void>("mods_open_folder", { key }),
  modsOpenUrl: (url: string) => invoke<void>("mods_open_url", { url }),
  modsProfile: (key: string, action: ModProfileAction) => invoke<ModsView>("mods_profile", { key, action }),
  modsProfileInspect: (key: string, path: string) => invoke<ModProfileImport>("mods_profile_inspect", { key, path }),
  modsBackups: () => invoke<ModBackups>("mods_backups"),
  modsBackup: (action: ModBackupAction) => invoke<ModBackups>("mods_backup", { action }),
  modsSearch: (key: string, term: string, page: number) => invoke<{ total: number; items: ModHit[] }>("mods_search", { key, term, page }),
  modsFetch: (key: string, wanted: { projectId: string; versionId: string | null }[]) => invoke<ModPreview>("mods_fetch", { key, wanted }),
  modsUpdates: (key: string) => invoke<ModUpdates>("mods_updates", { key }),

  // Quick Tools – Notizblock
  listNotes: () => invoke<Note[]>("list_notes"),
  createNote: () => invoke<Note>("create_note"),
  updateNote: (id: number, title: string, content: string) => invoke<Note>("update_note", { id, title, content }),
  setNotePinned: (id: number, pinned: boolean) => invoke<Note>("set_note_pinned", { id, pinned }),
  deleteNote: (id: number) => invoke<void>("delete_note", { id }),

  // Quick Tools – Schnellzugriffe
  listShortcuts: () => invoke<Shortcut[]>("list_shortcuts"),
  createShortcut: (input: ShortcutInput) => invoke<Shortcut>("create_shortcut", { input }),
  updateShortcut: (id: number, input: ShortcutInput) => invoke<Shortcut>("update_shortcut", { id, input }),
  deleteShortcut: (id: number) => invoke<void>("delete_shortcut", { id }),
  openShortcut: (id: number) => invoke<void>("open_shortcut", { id }),
  discordInstalled: () => invoke<boolean>("discord_installed"),

  // Quick Tools – Timer
  listTimers: () => invoke<TimerInfo[]>("list_timers"),
  startTimer: (label: string, durationSecs: number) => invoke<TimerInfo>("start_timer", { label, durationSecs }),
  cancelTimer: (id: number) => invoke<void>("cancel_timer", { id }),

  // Quick Tools – Screenshots
  screenshotSources: () => invoke<ScreenshotSource[]>("screenshot_sources"),
  listScreenshots: (sourceId?: string, limit?: number, appId?: number) =>
    invoke<Screenshot[]>("list_screenshots", { sourceId: sourceId ?? null, appId: appId ?? null, limit: limit ?? null }),
  screenshotGames: () => invoke<ScreenshotGame[]>("screenshot_games"),
  openScreenshot: (path: string) => invoke<void>("open_screenshot", { path }),
  revealScreenshot: (path: string) => invoke<void>("reveal_screenshot", { path }),
  addScreenshotFolder: (path: string) => invoke<ScreenshotSource[]>("add_screenshot_folder", { path }),
  removeScreenshotFolder: (path: string) => invoke<ScreenshotSource[]>("remove_screenshot_folder", { path }),

  // Performance Center
  getPerfHistory: (range: PerfRange) => invoke<PerfHistory>("get_perf_history", { range }),
  getPerfGames: () => invoke<GamePerf[]>("get_perf_games"),
  getPerfInfo: () => invoke<PerfInfo>("get_perf_info"),
  setPerfRecording: (enabled: boolean) => invoke<void>("set_perf_recording", { enabled }),
  clearPerfHistory: () => invoke<number>("clear_perf_history"),

  // Customization Studio – gespeicherte Layouts
  listLayouts: () => invoke<SavedLayout[]>("list_layouts"),
  saveLayout: (name: string, layout: string) => invoke<SavedLayout[]>("save_layout", { name, layout }),
  deleteLayout: (id: number) => invoke<SavedLayout[]>("delete_layout", { id }),

  // Einstellungen – System
  wasRestored: () => invoke<boolean>("was_restored"),
  restartApp: () => invoke<void>("restart_app"),
  listBackups: () => invoke<BackupInfo[]>("list_backups"),
  createBackup: (kind: "manual" | "update" = "manual") => invoke<BackupInfo>("create_backup", { kind }),
  deleteBackup: (fileName: string) => invoke<void>("delete_backup", { fileName }),
  exportBackup: (fileName: string, target: string) => invoke<void>("export_backup", { fileName, target }),
  inspectBackup: (path: string) => invoke<BackupManifest>("inspect_backup", { path }),
  restoreBackup: (source: string) => invoke<BackupManifest>("restore_backup", { source }),
  cancelRestore: () => invoke<void>("cancel_restore"),
  openBackupFolder: () => invoke<void>("open_backup_folder"),
  dbInfo: () => invoke<DbInfo>("db_info"),
  dbOptimize: () => invoke<{ before: number; after: number }>("db_optimize"),
  dbIntegrity: () => invoke<string>("db_integrity"),
  openDataFolder: () => invoke<void>("open_data_folder"),
  getAutostart: () => invoke<boolean>("get_autostart"),
  setAutostart: (enabled: boolean) => invoke<boolean>("set_autostart", { enabled }),
  testNotification: () => invoke<void>("test_notification"),
  previewSound: (id: string, volume: number) => invoke<void>("preview_sound", { id, volume }),

  // PC Monitor
  /** Neueste Hardwarewerte; null = Messung startet gerade. Hält die Messung aktiv. */
  monitorSnapshot: () => invoke<Snapshot | null>("monitor_snapshot"),
  listProcesses: () => invoke<ProcessInfo[]>("list_processes"),
  killProcesses: (pids: number[], name: string) => invoke<KillReport>("kill_processes", { pids, name }),
  temperatureStatus: () => invoke<{ source: string | null; temperature: number | null }>("temperature_status"),
  openLhmDownload: () => invoke<void>("open_lhm_download"),
};
