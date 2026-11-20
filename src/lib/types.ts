// Gemeinsame Datentypen zwischen Frontend und Backend.
// Muss mit den Rust-Strukturen in src-tauri/src übereinstimmen.

export interface AppInfo {
  name: string;
  version: string;
  dbPath: string;
  schemaVersion: number;
  platform: string;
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
}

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
