// Spielesuche: Gruppen und Vorauswahl (ohne Oberfläche, testbar).
import type { FoundGame, GameSource } from "../../lib/types";
import { t } from "../../lib/i18n";

export const SOURCE_LABEL: Record<GameSource, string> = {
  steam: "Steam",
  epic: "Epic Games",
  riot: "Riot",
  gog: "GOG",
  ubisoft: "Ubisoft",
  ea: "EA",
  battlenet: "Battle.net",
  rockstar: "Rockstar",
  windows: "Windows",
  folder: t("Ordner"),
  minecraft: "Minecraft",
  curseforge: "CurseForge",
  modrinth: "Modrinth",
  lunar: "Lunar Client",
};

export const keyOf = (g: FoundGame) => `${g.source}:${g.externalId}`;

export interface FoundGroups {
  /** Über einen Launcher gefunden */
  launcher: FoundGame[];
  /** Aus den gewählten Spiele-Ordnern */
  folder: FoundGame[];
  /** Windows-Programmliste, Spiel-Dateien im Ordner gefunden */
  likely: FoundGame[];
  /** Windows-Programmliste, sonstige Programme */
  other: FoundGame[];
}

export function groupFound(list: FoundGame[]): FoundGroups {
  const g: FoundGroups = { launcher: [], folder: [], likely: [], other: [] };
  for (const x of list) {
    if (!x.suggestion) g.launcher.push(x);
    else if (x.source === "folder") g.folder.push(x);
    else if (x.likely) g.likely.push(x);
    else g.other.push(x);
  }
  return g;
}

/**
 * Vorauswahl: neue Launcher-Spiele und Ordner-Treffer mit Spiel-Dateien. Vorschläge aus der Windows-Programmliste
 * wählt der Nutzer selbst. `keep` = bisherige Auswahl (bleibt erhalten, wenn neu gesucht wird).
 */
export function initialSelection(list: FoundGame[], keep?: Set<string>): Set<string> {
  const fresh = list.filter((g) => !g.inLibrary);
  if (keep) return new Set(fresh.map(keyOf).filter((k) => keep.has(k)).concat(fresh.filter((g) => g.source === "folder" && g.likely).map(keyOf)));
  return new Set(fresh.filter((g) => !g.suggestion || (g.source === "folder" && g.likely)).map(keyOf));
}
