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
  favorite: boolean;
  categories: string[];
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

export interface AutoCoverReport {
  updated: number;
  notFound: string[];
  failed: string[];
}
