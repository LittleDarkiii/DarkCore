// Gemeinsame Datentypen zwischen Frontend und Backend.
// Muss mit den Rust-Strukturen in src-tauri/src/commands übereinstimmen.

export interface AppInfo {
  name: string;
  version: string;
  dbPath: string;
  schemaVersion: number;
  platform: string;
}

export type Settings = Record<string, string>;
