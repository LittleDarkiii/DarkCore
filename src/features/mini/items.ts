// Mini-Modus: welche Bausteine im kleinen Fenster erscheinen, in welcher Reihenfolge, und wie das Fenster aussieht.
// Alles liegt in Einstellungen (mini.*), damit Hauptfenster und Mini-Fenster dieselben Werte sehen.
import { t } from "../../lib/i18n";
import type { ModuleId } from "../../lib/types";

export const MINI_ITEMS_SETTING = "mini.items";
export const MINI_KEYS = {
  size: "mini.size",
  width: "mini.width",
  opacity: "mini.opacity",
  locked: "mini.locked",
  header: "mini.header",
  commandActions: "mini.commandActions",
  launchGames: "mini.launchGames",
  showcase: "mini.showcase",
} as const;

export type MiniItemId =
  | "clock"
  | "session"
  | "today"
  | "goals"
  | "showcase"
  | "music"
  | "timer"
  | "launch"
  | "command"
  | "cpu"
  | "cpuTemp"
  | "gpu"
  | "gpuTemp"
  | "ram"
  | "vram"
  | "net"
  | "disks";

export type MiniGroup = "time" | "media" | "system";

export const MINI_ITEMS: { id: MiniItemId; label: string; group: MiniGroup; module?: ModuleId }[] = [
  { id: "clock", label: t("Uhrzeit"), group: "time" },
  { id: "session", label: t("Spielzeit der Sitzung"), group: "time" },
  { id: "today", label: t("Spielzeit heute"), group: "time" },
  { id: "goals", label: t("Ziele & Serien"), group: "time" },
  { id: "showcase", label: t("Erfolgs-Vitrine"), group: "time" },
  { id: "timer", label: t("Gaming-Timer"), group: "time" },
  { id: "music", label: t("Musik"), group: "media", module: "music" },
  { id: "launch", label: t("Schnellstart (Spiele)"), group: "media" },
  { id: "command", label: "COMMAND", group: "media", module: "command" },
  { id: "cpu", label: t("CPU-Auslastung"), group: "system" },
  { id: "cpuTemp", label: t("CPU-Temperatur"), group: "system" },
  { id: "gpu", label: t("GPU-Auslastung"), group: "system" },
  { id: "gpuTemp", label: t("GPU-Temperatur"), group: "system" },
  { id: "ram", label: t("Arbeitsspeicher"), group: "system" },
  { id: "vram", label: t("Grafikspeicher (VRAM)"), group: "system" },
  { id: "net", label: t("Netzwerk"), group: "system" },
  { id: "disks", label: t("Datenträger (frei)"), group: "system" },
];

export const MINI_GROUP_LABEL: Record<MiniGroup, string> = {
  time: t("Zeit & Spielzeit"),
  media: t("Musik, Spiele & Aktionen"),
  system: t("Systemwerte"),
};

export const DEFAULT_MINI_ITEMS: MiniItemId[] = ["clock", "session", "cpu", "gpu", "ram"];

const KNOWN = new Set<string>(MINI_ITEMS.map((i) => i.id));
const SYSTEM = new Set<string>(MINI_ITEMS.filter((i) => i.group === "system").map((i) => i.id));

/** Gespeicherte Auswahl robust einlesen (unbekannte/doppelte Einträge fallen weg). */
export function parseMiniItems(raw: string | undefined): MiniItemId[] {
  if (raw == null || raw === "") return DEFAULT_MINI_ITEMS;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return DEFAULT_MINI_ITEMS;
    return [...new Set(v.filter((x): x is MiniItemId => typeof x === "string" && KNOWN.has(x)))];
  } catch {
    return DEFAULT_MINI_ITEMS;
  }
}

/** Braucht die Auswahl Hardware-Messwerte? (Sonst misst der Mini-Modus gar nichts.) */
export const needsMonitor = (items: MiniItemId[]) => items.some((i) => SYSTEM.has(i));

/** Eintrag ein-/ausschalten (neue Einträge kommen ans Ende). */
export function toggleMiniItem(items: MiniItemId[], id: MiniItemId): MiniItemId[] {
  return items.includes(id) ? items.filter((i) => i !== id) : [...items, id];
}

/** Eintrag um eine Position verschieben. */
export function moveMiniItem(items: MiniItemId[], id: MiniItemId, by: -1 | 1): MiniItemId[] {
  const from = items.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

// ── Aussehen ────────────────────────────────────────────────

export type MiniSize = "s" | "m" | "l";
export type MiniWidth = "narrow" | "normal" | "wide";

export const MINI_WIDTH_PX: Record<MiniWidth, number> = { narrow: 210, normal: 248, wide: 320 };
export const MINI_OPACITIES = [100, 90, 80, 70, 60] as const;

export interface MiniLook {
  size: MiniSize;
  width: MiniWidth;
  /** Deckkraft des Hintergrunds in Prozent */
  opacity: number;
  locked: boolean;
  header: boolean;
}

export function parseMiniLook(values: Record<string, string | undefined>): MiniLook {
  const size = values[MINI_KEYS.size];
  const width = values[MINI_KEYS.width];
  const opacity = Number(values[MINI_KEYS.opacity]);
  return {
    size: size === "s" || size === "l" ? size : "m",
    width: width === "narrow" || width === "wide" ? width : "normal",
    opacity: (MINI_OPACITIES as readonly number[]).includes(opacity) ? opacity : 100,
    locked: values[MINI_KEYS.locked] === "1",
    header: values[MINI_KEYS.header] !== "0",
  };
}

/** Liste von IDs (COMMAND-Aktionen, Spiele) aus einer Einstellung lesen – höchstens `max`. */
export function parseIdList(raw: string | undefined, max: number): number[] | null {
  if (raw == null || raw === "") return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return null;
    return [...new Set(v.filter((x): x is number => Number.isInteger(x) && x > 0))].slice(0, max);
  } catch {
    return null;
  }
}

/** Erfolgs-Vitrine: angepinnte Erfolge oder der Rang */
export type MiniShowcase = "pins" | "rank";
export const parseMiniShowcase = (raw: string | undefined): MiniShowcase => (raw === "rank" ? "rank" : "pins");

export const MAX_MINI_ACTIONS = 4;
export const MAX_MINI_GAMES = 3;
