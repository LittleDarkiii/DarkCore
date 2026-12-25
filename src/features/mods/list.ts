// Mod-Liste filtern und sortieren (ohne Oberfläche, testbar).
import type { ModIssue, ModItem, ModTarget } from "../../lib/types";
import { LOCALE, t } from "../../lib/i18n";

/** „fabric“ → „Fabric“ */
export const loaderName = (l: string | null): string | null => l && (l === "neoforge" ? "NeoForge" : l[0].toUpperCase() + l.slice(1));

export type ModSort = "name" | "installed" | "size";

export interface ModFilter {
  query: string;
  state: "" | "on" | "off" | "problem";
  category: string;
  source: string;
}

export const NO_FILTER: ModFilter = { query: "", state: "", category: "", source: "" };

export const CATEGORY_LABEL: Record<string, string> = { map: t("Karte"), script: t("Skript"), vehicle: t("Fahrzeug oder Gerät"), library: t("Bibliothek") };
export const SOURCE_LABEL: Record<string, string> = { modrinth: "Modrinth", curseforge: "CurseForge", file: t("Aus einer Datei"), "": t("Unbekannt") };

export const nameOf = (m: { file: string; meta: { name: string } }): string => m.meta.name || m.file;

/** Zeitpunkt für „installiert am“: von DARKCORE installiert, sonst das Datum der Datei (dann nur ungefähr) */
export const installedMs = (m: ModItem): number => (m.installedAt ? Date.parse(m.installedAt) : m.modified * 1000);

/** Dateien mit einem Befund. „Angaben fehlen“ ist kein Problem der Mod. */
export function problemFiles(issues: ModIssue[]): Map<string, ModIssue> {
  const order = { sure: 0, possible: 1, warning: 2, missing: 3 };
  const map = new Map<string, ModIssue>();
  for (const i of [...issues].sort((a, b) => order[a.level] - order[b.level])) {
    if (i.level === "missing") continue;
    for (const f of i.files) if (!map.has(f)) map.set(f, i);
  }
  return map;
}

export function visibleMods(mods: ModItem[], f: ModFilter, sort: ModSort, problems: Map<string, ModIssue>): ModItem[] {
  const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
  const byName = (a: ModItem, b: ModItem) => nameOf(a).localeCompare(nameOf(b), LOCALE, { sensitivity: "base" });
  return mods
    .filter((m) => {
      if (f.state === "on" && !m.enabled) return false;
      if (f.state === "off" && m.enabled) return false;
      if (f.state === "problem" && !problems.has(m.file)) return false;
      if (f.category && m.meta.category !== f.category) return false;
      if (f.source && m.source !== (f.source === "unknown" ? "" : f.source)) return false;
      if (!words.length) return true;
      const text = `${m.meta.name} ${m.file} ${m.meta.author} ${m.meta.version} ${m.meta.id}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => (sort === "size" ? b.size - a.size : sort === "installed" ? installedMs(b) - installedMs(a) : 0) || byName(a, b));
}

/** Modrinth kann nur helfen, wenn Minecraft-Version und Mod-Loader bekannt sind */
export const usesModrinth = (x: ModTarget): boolean => x.adapter === "minecraft" && Boolean(x.gameVersion && x.loader);
