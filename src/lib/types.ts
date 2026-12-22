// Gemeinsame Datentypen zwischen Frontend und Backend.
// Muss mit den Rust-Strukturen in src-tauri/src übereinstimmen.

export interface AppInfo {
  name: string;
  version: string;
  dbPath: string;
  schemaVersion: number;
  platform: string;
  /** Demo-Version mit Beispieldaten */
  demo: boolean;
}

export type Settings = Record<string, string>;

export interface Game {
  id: number;
  name: string;
  description: string;
  coverFile: string | null;
  /** Vollständiger Dateipfad des Covers (für die Anzeige über convertFileSrc). */
  coverPath: string | null;
  exePath: string;
  exeExists: boolean;
  launchArgs: string;
  installPath: string;
  /** Optionaler Prozessname für die Spielzeit-Erfassung */
  processName: string;
  source: string;
  favorite: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
  lastPlayedAt: string | null;
  categories: string[];
  /** Backlog: null = nicht im Backlog */
  backlogStatus: BacklogStatus | null;
  /** Fortschritt in Prozent (selbst eingetragen) */
  progress: number | null;
  backlogUpdatedAt: string | null;
  /** Spielzeit automatisch erfassen? (aus = z. B. Wallpaper Engine) */
  track: boolean;
  /** ID beim Launcher (z. B. Steam-App-ID), falls importiert */
  externalId: string | null;
  /** Variante von diesem Spiel (z. B. ein Minecraft-Modpack) */
  parentId: number | null;
  /** Erkennung über die Java-Befehlszeile (Spielordner) */
  matchCmd: string | null;
}

export type BacklogStatus = "planned" | "playing" | "completed" | "dropped";

export interface GameInput {
  name: string;
  description: string;
  coverFile: string | null;
  exePath: string;
  launchArgs: string;
  installPath: string;
  processName: string;
  favorite: boolean;
  categories: string[];
}

// ── Spielzeit & Statistiken ──
export interface Bucket {
  /** Erster Tag des Zeitraums, YYYY-MM-DD */
  start: string;
  secs: number;
}

export interface GameTotal {
  gameId: number;
  secs: number;
  sessions: number;
  lastPlayed: string;
}

export interface Stats {
  totalSecs: number;
  todaySecs: number;
  weekSecs: number;
  monthSecs: number;
  sessionCount: number;
  avgSessionSecs: number;
  daysPlayed: number;
  longestSession: { gameId: number; startedAt: string; durationSecs: number } | null;
  bestDay: { date: string; secs: number } | null;
  longestStreak: number;
  currentStreak: number;
  perGame: GameTotal[];
  daily: Bucket[];
  weekly: Bucket[];
  monthly: Bucket[];
}

/** Spielzeit eines Zeitraums nach Spielen (Klick auf eine Säule) */
export interface Breakdown {
  from: string;
  to: string;
  totalSecs: number;
  games: { gameId: number; secs: number; sessions: { gameId: number; startedAt: string; durationSecs: number }[] }[];
}

export interface PlaySession {
  id: number;
  gameId: number;
  gameName: string;
  startedAt: string;
  endedAt: string;
  durationSecs: number;
  source: "tracked" | "manual";
  note: string;
}

export interface TrackerStatus {
  enabled: boolean;
  running: { gameId: number; startedAt: string }[];
  /** Spiele, die ohne Installationsordner/Prozessname nicht erkannt werden können */
  untrackable: number[];
}

export interface GameSetting {
  key: string;
  value: string;
}

export interface CategoryCount {
  name: string;
  gameCount: number;
}

export interface CoverRef {
  file: string;
  path: string;
}

export interface CoverCandidate {
  /** Eindeutig innerhalb der Liste, z. B. "steam:730" oder "sgdb:12345". */
  key: string;
  source: "steam" | "steamgriddb";
  title: string;
  previewUrl: string;
  appId: number | null;
  downloadUrl: string | null;
  /** Auf diesem PC installiert (über den EXE-Pfad erkannt). */
  installed: boolean;
}

// ── Launcher & Spiele-Scanner ──
export interface LauncherInfo {
  id: string;
  name: string;
  exePath: string | null;
  installed: boolean;
  running: boolean;
  custom: boolean;
}

/** Eigene Schriftdatei im DARKCORE-Datenordner „fonts“ */
export interface CustomFont {
  file: string;
  size: number;
}

export type GameSource =
  | "steam"
  | "epic"
  | "riot"
  | "gog"
  | "ubisoft"
  | "ea"
  | "battlenet"
  | "rockstar"
  | "windows"
  | "folder"
  | "minecraft"
  | "curseforge"
  | "modrinth"
  | "lunar";

export interface FoundGame {
  source: GameSource;
  externalId: string;
  name: string;
  installPath: string;
  launchTarget: string;
  launchArgs: string;
  inLibrary: boolean;
  /** Kein Launcher-Treffer, sondern ein Vorschlag (Windows-Programmliste oder Ordner) */
  suggestion: boolean;
  /** Spiel-Dateien (Engine, Spiele-Bibliotheken) im Ordner gefunden */
  likely: boolean;
}

// ── Quick Tools ──
export interface Note {
  id: number;
  title: string;
  content: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ShortcutKind = "folder" | "program" | "url";

export interface Shortcut {
  id: number;
  name: string;
  kind: ShortcutKind;
  target: string;
  args: string;
  position: number;
}

export interface ShortcutInput {
  name: string;
  kind: ShortcutKind;
  target: string;
  args: string;
}

export interface TimerInfo {
  id: number;
  label: string;
  durationSecs: number;
  endsAt: string;
}

export interface ScreenshotSource {
  id: string;
  name: string;
  path: string;
  kind: "windows" | "xbox" | "steam" | "custom";
}

export interface Screenshot {
  path: string;
  name: string;
  sourceId: string;
  modified: number;
  size: number;
  /** Steam-Spiel des Screenshots (nur Steam-Ordner) */
  appId: number | null;
}

/** Steam-Spiel mit Screenshots (Spielfilter) */
export interface ScreenshotGame {
  appId: number;
  name: string;
  gameId: number | null;
  count: number;
  newest: number;
}

// ── Performance Center ──
export type PerfRange = "1h" | "6h" | "24h" | "7d" | "30d" | "90d" | "1y";

export interface PerfPoint {
  /** Beginn des Zeitraums (Sekunden seit 1970) */
  t: number;
  cpu: number | null;
  cpuMax: number | null;
  gpu: number | null;
  ram: number | null;
  cpuTemp: number | null;
  gpuTemp: number | null;
  netRx: number | null;
  netTx: number | null;
}

export interface PerfHistory {
  from: number;
  to: number;
  bucketSecs: number;
  points: PerfPoint[];
  minutes: number;
}

export interface GamePerf {
  gameId: number;
  minutes: number;
  cpuAvg: number;
  gpuAvg: number | null;
  gpuMax: number | null;
  ramAvg: number;
  cpuTempMax: number | null;
  gpuTempMax: number | null;
  lastSeen: number;
}

export interface PerfInfo {
  recording: boolean;
  oldest: number | null;
  retentionDays: number;
  /** Danach bleiben Stundenwerte so viele Tage erhalten */
  hourlyDays: number;
}

export interface SavedLayout {
  id: number;
  name: string;
  layout: string;
  createdAt: string;
}

// ── Einstellungen: Datensicherung & Datenbank ──
export interface BackupManifest {
  app: string;
  appVersion: string;
  schemaVersion: number;
  createdAt: string;
  kind: "manual" | "auto" | "safety" | "update";
  games: number;
  sessions: number;
}

export interface BackupInfo extends BackupManifest {
  fileName: string;
  path: string;
  size: number;
}

export interface DbInfo {
  path: string;
  dataDir: string;
  sizeBytes: number;
  schemaVersion: number;
  games: number;
  sessions: number;
  perfMinutes: number;
  notes: number;
  shortcuts: number;
  covers: number;
  coversBytes: number;
}

// ── PC Monitor ── `null` = auf diesem System nicht messbar
export interface CpuStats {
  model: string;
  physicalCores: number | null;
  threads: number;
  usage: number;
  perCore: number[];
  clockMhz: number | null;
  baseClockMhz: number | null;
  temperature: number | null;
  temperatureSource: string | null;
}

export interface MemoryStats {
  total: number;
  used: number;
  available: number;
}

export interface GpuStats {
  name: string;
  source: "nvml" | "windows";
  usage: number | null;
  temperature: number | null;
  vramTotal: number | null;
  vramUsed: number | null;
  coreClockMhz: number | null;
  memoryClockMhz: number | null;
  powerWatts: number | null;
  fanPercent: number | null;
}

export interface DiskStats {
  mount: string;
  label: string;
  kind: "SSD" | "HDD" | "Unbekannt";
  removable: boolean;
  total: number;
  available: number;
  readBps: number;
  writeBps: number;
}

export interface NetworkStats {
  rxBps: number;
  txBps: number;
  rxSession: number;
  txSession: number;
}

export interface Snapshot {
  timestamp: number;
  uptimeSecs: number | null;
  cpu: CpuStats;
  memory: MemoryStats;
  gpu: GpuStats | null;
  disks: DiskStats[];
  network: NetworkStats;
}

export interface AutoCoverReport {
  updated: number;
  notFound: string[];
  failed: string[];
}

// ── Module (COMMAND, Systemwächter) ─────────────────────────

export type ModuleId = "command" | "watchdog" | "music" | "quiz";

/** Quiz: Rekorde und zuletzt gestellte Fragen */
export interface QuizState {
  best: { quiz: string; runs: number; best: number; total: number; lastAt: string }[];
  /** Frage → wann zuletzt gestellt */
  seen: Record<string, string>;
}

// ── Modul Musik ─────────────────────────────────────────────

export interface NowPlaying {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  positionSecs: number | null;
  durationSecs: number | null;
  listenedSecs: number;
  /** Album-Cover (Dateiname im Cover-Ordner) */
  art: string | null;
  /** Zeitpunkt der Messung (UTC, ISO) */
  sampledAt: string;
  /** Player, aus dem der Song kommt (z. B. „Spotify“, „YouTube Music“) */
  player: string;
}

export interface MusicStreak {
  current: number;
  longest: number;
  days: number;
}

export interface RecentPlay {
  id: number;
  title: string;
  artist: string;
  album: string;
  startedAt: string;
  listenedSecs: number;
  art: string | null;
  game: string | null;
  /** Player, aus dem der Song kam */
  source: string;
}

export interface MusicStats {
  from: string;
  to: string;
  totalSecs: number;
  plays: number;
  uniqueTracks: number;
  topTracks: { title: string; artist: string; album: string; plays: number; secs: number; art: string | null }[];
  topArtists: { artist: string; plays: number; secs: number }[];
  topAlbums: { album: string; artist: string; plays: number; secs: number; art: string | null }[];
  daily: { start: string; secs: number }[];
  /** Hörzeit je Monat (start = erster des Monats), vom ersten Monat mit Musik bis „to“ */
  monthly: { start: string; secs: number }[];
  /** Hörzeit [Wochentag 0 = Mo][Stunde 0–23] */
  hours: number[][];
}

export type AchievementCategory =
  | "game"
  | "total"
  | "games"
  | "sessions"
  | "streak"
  | "launchers"
  | "completed"
  | "hidden"
  | "musicTotal"
  | "artist"
  | "album"
  | "song"
  | "artists"
  | "musicStreak"
  | "musicGaming";
export type AchievementGroup = "games" | "music";
export type AchievementTier = "bronze" | "silver" | "gold" | "core";

/** Erfolg mit Fortschritt. Versteckte haben weder Namen noch Werte, solange sie gesperrt sind. */
export interface Achievement {
  id: string;
  group: AchievementGroup;
  category: AchievementCategory;
  tier: AchievementTier;
  name: string | null;
  description: string | null;
  percent: number;
  /** Sekunden bei „game“ und „total“, sonst Anzahl */
  value: number;
  target: number;
  days: number;
  daysTarget: number;
  gameId: number | null;
  /** Name beim Freischalten (bleibt, auch wenn das Spiel gelöscht wurde) */
  gameName: string | null;
  /** Musik: Künstler, Album oder Song */
  subject: string | null;
  /** Musik: Album-Cover */
  art: string | null;
  unlockedAt: string | null;
  seen: boolean;
}

/** Ergebnis eines Szenarios im Prüffeld (nur Demo) */
export interface DemoCheck {
  id: string;
  title: string;
  ok: boolean;
  expected: string[];
  unlocked: string[];
}

/** Spiele-Wochenrückblick */
export interface GameRecap {
  from: string;
  to: string;
  week: number;
  year: number;
  totalSecs: number;
  prevTotalSecs: number;
  sessions: number;
  daysPlayed: number;
  /** Spielzeit je Tag, Montag zuerst */
  daily: number[];
  /** Varianten zählen beim übergeordneten Spiel; topVariant = [Spiel-ID, Sekunden] der meistgespielten Variante */
  topGames: { gameId: number; secs: number; sessions: number; topVariant: [number, number] | null }[];
  longest: { gameId: number; secs: number; startedAt: string } | null;
  /** In dieser Woche durchgespielte Spiele (Backlog) */
  completed: number[];
  /** In dieser Woche freigeschaltete Erfolge */
  achievements: { id: string; name: string; tier: AchievementTier; category: AchievementCategory }[];
  firstWeek: string | null;
}

/** Wochenrückblick (Musik) */
export interface WeekRecap {
  from: string;
  to: string;
  week: number;
  year: number;
  stats: MusicStats;
  prevTotalSecs: number;
  game: { gameId: number; name: string; coverFile: string | null; musicSecs: number; playSecs: number } | null;
  players: { name: string; secs: number }[];
  /** Montag der ersten Woche mit Musik */
  firstWeek: string | null;
  /** In dieser Woche freigeschaltete Musik-Erfolge */
  achievements: GameRecap["achievements"];
}

export interface ModuleState {
  id: ModuleId;
  enabled: boolean;
  /** Läuft gerade ein Hintergrund-Dienst dieses Moduls? */
  serviceRunning: boolean;
}

// ── COMMAND ─────────────────────────────────────────────────

export type CommandStep =
  | { type: "launchGame"; gameId: number }
  | { type: "launchLauncher"; launcherId: string }
  | { type: "openShortcut"; shortcutId: number }
  | { type: "startProgram"; path: string; args: string; approvedHash?: string | null; approve?: boolean }
  | { type: "openUrl"; url: string }
  | { type: "openFolder"; path: string }
  | { type: "startTimer"; label: string; minutes: number }
  | { type: "notify"; title: string; message: string }
  | { type: "wait"; seconds: number }
  | { type: "runAction"; actionId: number }
  | { type: "openProject"; projectId: number };

export type CommandStepType = CommandStep["type"];
export type ScriptApproval = "notNeeded" | "approved" | "missing" | "changed";
export type OnError = "stop" | "continue";

export interface CommandAction {
  id: number;
  name: string;
  icon: string;
  description: string;
  steps: CommandStep[];
  onError: OnError;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  /** Freigabe-Stand je Schritt (nur bei Skripten relevant) */
  scriptApprovals: ScriptApproval[];
  running: boolean;
  triggers: CommandTrigger[];
}

export type TriggerEvent = "gameStart" | "gameEnd";
export type TriggerScope = "game" | "category" | "any";

export interface CommandTriggerInput {
  event: TriggerEvent;
  scope: TriggerScope;
  gameId: number | null;
  category: string | null;
  /** Nur bei Spielende: Mindestspielzeit in Minuten (0 = immer) */
  minMinutes: number;
  enabled: boolean;
}

export interface CommandTrigger extends CommandTriggerInput {
  id: number;
  actionId: number;
}

export interface CommandActionInput {
  name: string;
  icon: string;
  description: string;
  steps: CommandStep[];
  onError: OnError;
  enabled: boolean;
}

export type RunTrigger = "manual" | "gameStart" | "gameEnd";
export type RunStatus = "running" | "ok" | "partial" | "failed";

export interface CommandRunError {
  step: number;
  label: string;
  message: string;
}

export interface CommandRun {
  id: number;
  actionId: number | null;
  actionName: string;
  trigger: RunTrigger;
  triggerDetail: string;
  startedAt: string;
  finishedAt: string | null;
  status: RunStatus;
  stepsTotal: number;
  stepsOk: number;
  errors: CommandRunError[];
}

export interface ActiveRun {
  runId: number;
  actionId: number;
  actionName: string;
  trigger: RunTrigger;
  step: number;
  stepsTotal: number;
  label: string;
  startedAt: string;
}

// ── Systemwächter & Mitteilungen ────────────────────────────

export interface WatchdogRule {
  enabled: boolean;
  threshold: number;
}

/** Speicherplatz-Regel; `mount` leer = alle internen Laufwerke */
export interface WatchdogDiskRule extends WatchdogRule {
  mount: string;
}

/** Temperaturen in °C, RAM in % belegt, Speicherplatz in % frei */
export interface WatchdogRules {
  cpuTemp: WatchdogRule;
  gpuTemp: WatchdogRule;
  ram: WatchdogRule;
  disks: WatchdogDiskRule[];
}

export interface NotificationEntry {
  id: number;
  category: string;
  title: string;
  body: string;
  priority: "normal" | "important" | "critical";
  /** Während eines Spiels gesammelt und erst danach gezeigt */
  deferred: boolean;
  createdAt: string;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  /** Anteil an der gesamten CPU (0–100 %) */
  cpu: number;
  /** Arbeitsspeicher in Bytes */
  memory: number;
  exe: string | null;
  /** Windows-Kernprozess oder DARKCORE selbst – kann nicht beendet werden */
  protected: boolean;
}

export interface KillReport {
  killed: number;
  gone: number;
  denied: number;
}

// ── Gaming Project Manager ──────────────────────────────────

export type ProjectKind = "modding" | "content" | "dev" | "other";
export type ProjectStatus = "idea" | "active" | "paused" | "done";
export type TaskStatus = "todo" | "doing" | "done";
export type TaskPriority = "low" | "normal" | "high";

export interface Project {
  id: number;
  name: string;
  kind: ProjectKind;
  status: ProjectStatus;
  color: string;
  description: string;
  notes: string;
  gameIds: number[];
  createdAt: string;
  updatedAt: string;
  /** Projekt-Deadline (JJJJ-MM-TT) */
  deadline: string | null;
  /** Im Archiv */
  archived: boolean;
}

export interface ProjectInput {
  name: string;
  kind: ProjectKind;
  status: ProjectStatus;
  color: string;
  description: string;
  gameIds: number[];
  deadline: string | null;
}

export interface ProjectSummary extends Project {
  tasksTodo: number;
  tasksDoing: number;
  tasksDone: number;
  tasksOverdue: number;
  /** [Titel, Datum] der nächsten fälligen offenen Aufgabe */
  nextDue: [string, string] | null;
  resources: number;
  milestonesTotal: number;
  milestonesDone: number;
}

export interface CheckItem {
  id: number;
  text: string;
  done: boolean;
}

export interface Milestone {
  id: number;
  projectId: number;
  title: string;
  dueDate: string | null;
  done: boolean;
}

export interface ProjectLabel {
  id: number;
  projectId: number;
  name: string;
  color: string;
}

export interface ProjectTask {
  id: number;
  projectId: number;
  title: string;
  details: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  position: number;
  createdAt: string;
  completedAt: string | null;
  /** IDs der Labels */
  labels: number[];
  checklist: CheckItem[];
}

export interface TaskInput {
  title: string;
  details: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  /** weglassen = unverändert */
  labels?: number[];
  /** weglassen = unverändert */
  checklist?: { text: string; done: boolean }[];
}

export type ResourceKind = "folder" | "file" | "url";

export interface ProjectResource {
  id: number;
  projectId: number;
  kind: ResourceKind;
  label: string;
  target: string;
}

export interface ProjectDetail {
  project: Project;
  tasks: ProjectTask[];
  resources: ProjectResource[];
  milestones: Milestone[];
  labels: ProjectLabel[];
}

// ── Feedback ──
export type FeedbackCategory = "feature" | "bug" | "other";

export interface FeedbackInput {
  category: FeedbackCategory;
  message: string;
  contact: string;
  /** Unsichtbares Formularfeld (Spam-Schutz) */
  website: string;
  /** Wie lange das Formular offen war (Spam-Schutz) */
  elapsedMs: number;
}
