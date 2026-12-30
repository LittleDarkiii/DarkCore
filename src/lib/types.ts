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
  /** „100 % geschafft“, selbst markiert */
  perfect: boolean;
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

export type ModuleId = "command" | "watchdog" | "music" | "quiz" | "discovery" | "mods";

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
  | "musicGaming"
  | "genres"
  | "fresh"
  | "long"
  | "days"
  | "weeks"
  | "weekend"
  | "afterwork"
  | "loyal"
  | "rediscover"
  | "library"
  | "perfect"
  | "musicDays"
  | "musicMonths"
  | "albums"
  | "songs"
  | "appDays"
  | "areas"
  | "collection"
  | "quiz"
  | "quizPerfect"
  | "tasks"
  | "command"
  | "mods"
  | "wishes";
export type AchievementGroup = "games" | "music" | "app";
/** Seltenheit. „secret“ haben alle versteckten Erfolge. */
export type AchievementTier = "bronze" | "silver" | "gold" | "diamond" | "secret";

/** Erfolg mit Fortschritt. Versteckte haben weder Namen noch Werte, solange sie gesperrt sind. */
export interface Achievement {
  id: string;
  group: AchievementGroup;
  category: AchievementCategory;
  tier: AchievementTier;
  /** Rangpunkte, die der Erfolg einmalig bringt */
  rp: number;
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

/** Noch nicht gezeigter Aufstieg. `from` = null: erste Einstufung aus den bisherigen Erfolgen. */
export interface RankPromotion {
  from: number | null;
  to: number;
  gained: number;
}

/** Rang aus dem Punktebuch. Stufen: 0 = IRON 1 … 23 = IMMORTAL 3, 24 = CORE. */
export interface RankState {
  rp: number;
  step: number;
  /** Nötige Punkte je Stufe */
  steps: number[];
  history: { step: number; rp: number; reachedAt: string }[];
  promotion: RankPromotion | null;
}

/** Woraus der persönliche Kern (CORE-Belohnung) gebaut wird */
export interface CoreDna {
  /** Spielzeit je Stunde des Tages in Sekunden */
  hours: number[];
  games: { name: string; secs: number }[];
  totalSecs: number;
  daysPlayed: number;
  longestStreak: number;
  completed: number;
  since: string | null;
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
  /** Seite, die beim Anklicken aufgeht (ältere Einträge: keine) */
  route: string | null;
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

// ── Automatische Spieleerkennung ────────────────────────────

export interface ScanReport {
  found: number;
  waiting: string[];
  added: string[];
  moved: string[];
  durationMs: number;
  error: string | null;
}

export interface ScanStatus {
  enabled: boolean;
  autoAdd: boolean;
  intervalSecs: number;
  running: boolean;
  /** Unix-Sekunden */
  last: number | null;
  next: number | null;
  report: ScanReport | null;
  waiting: number;
}

export interface NewFound {
  game: FoundGame;
  foundAt: string;
  ignored: boolean;
  /** Name in der Bibliothek, falls es eine weitere Installation davon ist */
  also: string | null;
}

// ── Gemeinsame Spiele-Datenbank und Game Discovery ──────────

export interface StorePrice {
  cents: number;
  text: string;
  originalText: string;
  discount: number;
}

export interface StoreGame {
  appId: number;
  name: string;
  nameAlt: string;
  description: string;
  developers: string[];
  publishers: string[];
  releasedAt: number | null;
  comingSoon: boolean;
  releaseText: string;
  windows: boolean;
  mac: boolean;
  linux: boolean;
  singleplayer: boolean;
  multiplayer: boolean;
  coop: boolean;
  /** [Genre-Nummer, Gewicht] */
  tags: [number, number][];
  reviews: { percent: number; count: number; label: string } | null;
  free: boolean;
  price: StorePrice | null;
  cover: string | null;
  hero: string | null;
  header: string | null;
  adult: boolean;
  fetchedAt: number;
}

export interface CatalogEntry {
  id: number;
  name: string;
  store: StoreGame | null;
  storeIds: Record<string, string>;
  gameIds: number[];
  owned: boolean;
  installed: boolean;
  favorite: boolean;
  rating: number | null;
  hidden: boolean;
  wish: { addedAt: string; priority: number; note: string } | null;
  playtimeSecs: number;
  lastPlayedAt: string | null;
}

export type CatalogChange =
  | { type: "wish"; on: boolean }
  | { type: "wishDetails"; priority: number; note: string }
  | { type: "owned"; on: boolean }
  | { type: "rating"; value: number | null }
  | { type: "hidden"; on: boolean };

export type SectionKind = "forYou" | "popular" | "new" | "upcoming" | "upcomingForYou" | "similar" | "newGenres" | "random";

export interface DiscoverSection {
  items: { game: StoreGame; reason: string }[];
  about: string;
  fetchedAt: number;
}

export interface BrowseInput {
  term: string;
  tags: number[];
  status: "all" | "released" | "upcoming";
  sort: "popular" | "newest" | "name";
  page: number;
}

export interface BrowsePage {
  items: StoreGame[];
  total: number;
  more: boolean;
  fetchedAt: number;
}

export interface StoreOffer {
  store: "steam" | "gog" | "epic";
  title: string;
  url: string;
  price: string;
  original: string;
  discount: number;
  free: boolean;
  fetchedAt: number;
}

export interface DiscoverExtras {
  offers: StoreOffer[];
  art: { cover: string | null; hero: string | null; logo: string | null; icon: string | null };
  similar: StoreGame[];
}

// ── Mod Manager ─────────────────────────────────────────────

export interface ModTarget {
  key: string;
  adapter: "farming" | "minecraft" | "folder";
  name: string;
  gameId: number | null;
  gameVersion: string | null;
  loader: string | null;
  dir: string;
  managedBy: string | null;
  custom: boolean;
  canToggle: boolean;
  hasMeta: boolean;
  links: { name: string; url: string }[];
}

export interface ModTargetInfo extends ModTarget {
  exists: boolean;
  count: number;
  enabled: number;
  size: number;
  sure: number;
  profile: string | null;
}

export interface ModMeta {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  category: "" | "map" | "script" | "vehicle" | "library";
  deps: { id: string; kind: "required" | "optional" | "breaks"; versions: string[] }[];
  provides: string[];
  loaders: string[];
  descVersion: number | null;
  problem: "none" | "broken" | null;
}

export interface ModItem {
  file: string;
  path: string;
  enabled: boolean;
  folder: boolean;
  size: number;
  modified: number;
  installedAt: string | null;
  source: "" | "modrinth" | "curseforge" | "file";
  url: string;
  projectId: string;
  versionId: string;
  meta: ModMeta;
}

export type ModIssueLevel = "sure" | "possible" | "warning" | "missing";

export interface ModIssue {
  level: ModIssueLevel;
  code: string;
  title: string;
  text: string;
  files: string[];
}

export interface ModProfileItem {
  file: string;
  name: string;
  version: string;
  modId: string;
  projectId: string;
}

/** Eintrag einer Profil-Datei, verglichen mit den Mods auf diesem PC */
export interface ModProfileEntry extends ModProfileItem {
  status: "same" | "other" | "unsure" | "missing";
  localVersion: string;
}

/** Vorschau vor dem Import */
export interface ModProfileImport {
  name: string;
  /** Freier Name, falls es `name` schon gibt */
  suggested: string | null;
  game: string;
  notes: string[];
  entries: ModProfileEntry[];
  digest: string;
}

export interface ModProfile {
  id: number;
  name: string;
  active: boolean;
  updatedAt: string;
  items: ModProfileItem[];
  missing: ModProfileItem[];
  changed: boolean;
  /** Aus einer Datei und noch nie aktiviert */
  imported: boolean;
}

export interface ModsView {
  target: ModTarget;
  exists: boolean;
  running: boolean;
  mods: ModItem[];
  issues: ModIssue[];
  profiles: ModProfile[];
}

export interface ModIncoming {
  file: string;
  size: number;
  meta: ModMeta;
  status: "new" | "update" | "older" | "same" | "replace";
  replaces: string[];
  installedVersion: string;
  notes: string[];
}

export interface ModPreview {
  id: string;
  items: ModIncoming[];
  failed: [string, string][];
}

export type ModProfileAction =
  | { type: "create"; name: string }
  | { type: "rename"; id: number; name: string }
  | { type: "duplicate"; id: number }
  | { type: "delete"; id: number }
  | { type: "setFiles"; id: number; files: string[] }
  | { type: "saveActive" }
  | { type: "activate"; id: number; unsaved: "ask" | "save" | "discard" }
  | { type: "export"; id: number; path: string }
  | { type: "import"; path: string; name: string; digest: string };

export interface ModBackup {
  id: string;
  target: string;
  game: string;
  label: string;
  kind: "manual" | "auto" | "profile";
  createdAt: string;
  size: number;
  mods: { file: string; name: string; version: string; enabled: boolean; size: number }[];
}

export interface ModBackups {
  dir: string;
  items: ModBackup[];
}

export type ModBackupAction =
  | { type: "create"; key: string; label: string; files: string[]; profile: number | null }
  | { type: "restore"; key: string; id: string; files: string[] }
  | { type: "rename"; id: string; label: string }
  | { type: "delete"; id: string };

export interface ModHit {
  projectId: string;
  name: string;
  author: string;
  description: string;
  downloads: number;
  icon: string;
  url: string;
  installed: boolean;
}

export interface ModUpdate {
  file: string;
  name: string;
  current: string;
  available: string;
  published: string;
  kind: "release" | "beta" | "alpha";
  changelog: string;
  url: string;
  projectId: string;
  versionId: string;
}

export interface ModUpdates {
  updates: ModUpdate[];
  checked: number;
  unknown: string[];
}
