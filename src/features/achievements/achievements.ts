// Erfolge: reine Hilfsfunktionen (ohne React, testbar).
import { formatPlaytime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import type { Achievement, AchievementCategory, AchievementGroup, AchievementTier, ModuleId, Settings } from "../../lib/types";
import { isModuleEnabled } from "../../lib/modules";

/** Ausgewählte Lieblings-Erfolge (JSON-Liste von IDs) */
export const SHOWCASE_SETTING = "achievements.showcase";
export const MAX_SHOWCASE = 5;

export const CATEGORIES: Record<AchievementGroup, AchievementCategory[]> = {
  games: [
    "total", "game", "days", "streak", "weeks", "sessions", "long", "games", "genres", "fresh", "loyal", "rediscover",
    "weekend", "afterwork", "library", "launchers", "completed", "perfect", "hidden",
  ],
  music: ["musicTotal", "musicDays", "musicStreak", "artist", "musicMonths", "album", "song", "artists", "albums", "songs", "musicGaming", "hidden"],
  app: ["appDays", "areas", "collection", "quiz", "quizPerfect", "tasks", "command", "mods", "wishes", "hidden"],
};

export const GROUP_LABEL: Record<AchievementGroup, string> = { games: t("Spiele"), music: t("Musik"), app: "DARKCORE" };

/** Bereiche, die es nur mit eingeschaltetem Modul gibt */
const MODULE_OF: Partial<Record<AchievementCategory, ModuleId>> = { quiz: "quiz", quizPerfect: "quiz", command: "command", mods: "mods", wishes: "discovery" };

/** Erfolge ausgeschalteter Module ausblenden. Was dort schon freigeschaltet ist, bleibt sichtbar (Musik hat eine eigene Ansicht und fällt ganz weg). */
export const visibleAchievements = (list: Achievement[], values: Settings) =>
  list.filter((a) => {
    if (a.group === "music") return isModuleEnabled(values, "music");
    const module = MODULE_OF[a.category];
    return !module || a.unlockedAt != null || isModuleEnabled(values, module);
  });

export const CATEGORY_LABEL: Record<AchievementCategory, string> = {
  game: t("Stunden in einem Spiel"),
  total: t("Stunden insgesamt"),
  games: t("Verschiedene Spiele"),
  sessions: t("Spielsitzungen"),
  streak: t("Tage in Folge"),
  launchers: t("Verschiedene Launcher"),
  completed: t("Durchgespielt"),
  hidden: t("Versteckte Erfolge"),
  musicTotal: t("Musik insgesamt"),
  artist: t("Ein Künstler"),
  album: t("Ein Album"),
  song: t("Ein Song"),
  artists: t("Verschiedene Künstler"),
  musicStreak: t("Tage in Folge mit Musik"),
  musicGaming: t("Musik beim Zocken"),
  genres: t("Verschiedene Genres"),
  fresh: t("Neue Spiele in kurzer Zeit"),
  long: t("Lange Sitzungen"),
  days: t("Spieltage insgesamt"),
  weeks: t("Wochen in Folge"),
  weekend: t("Wochenenden"),
  afterwork: t("Abende unter der Woche"),
  loyal: t("Einem Spiel treu"),
  rediscover: t("Wieder ausgepackt"),
  library: t("Deine Bibliothek"),
  perfect: t("100 % geschafft"),
  musicDays: t("Tage mit Musik"),
  musicMonths: t("Einem Künstler treu"),
  albums: t("Verschiedene Alben"),
  songs: t("Verschiedene Songs"),
  appDays: t("Tage mit DARKCORE"),
  areas: t("Bereiche entdeckt"),
  collection: t("Erfolge gesammelt"),
  quiz: t("Quizrunden"),
  quizPerfect: t("Fehlerfreie Quizrunden"),
  tasks: t("Projekt-Aufgaben"),
  command: t("COMMAND-Aktionen"),
  mods: t("Installierte Mods"),
  wishes: t("Wunschliste"),
};

/** Was bei Musik-Erfolgen im Feld `subject` steht */
export const SUBJECT_LABEL: Partial<Record<AchievementCategory, string>> = { artist: t("Künstler"), musicMonths: t("Künstler"), album: t("Album"), song: t("Song") };

export const TIER_LABEL: Record<AchievementTier, string> = { bronze: t("Bronze"), silver: t("Silber"), gold: t("Gold"), diamond: t("Diamant"), secret: t("Geheim") };
export const TIERS: AchievementTier[] = ["bronze", "silver", "gold", "diamond", "secret"];

/** Verlauf des Badges (hell, dunkel) – feste Farben, auch für den Bild-Export */
export const TIER_COLORS: Record<AchievementTier, [string, string]> = {
  bronze: ["#c98a5a", "#6e3f20"],
  silver: ["#b9c2cc", "#5b6570"],
  gold: ["#e6b94a", "#8a5f10"],
  diamond: ["#9fe8ff", "#2a4fb8"],
  secret: ["#a06bff", "#2a0f52"],
};

/** Erfolge mit eigenen Farben (hell, dunkel) statt der Stufe */
const OWN_COLORS: Record<string, [string, string]> = {
  "hidden-5": ["#e04848", "#1c6b43"],
  "hidden-6": ["#f0c95a", "#3b2a78"],
};
export const badgeColors = (a: { id: string; tier: AchievementTier }) => OWN_COLORS[a.id] ?? TIER_COLORS[a.tier];

const TIME: AchievementCategory[] = ["game", "total", "musicTotal", "artist", "album", "musicGaming"];
const isTime = (a: Pick<Achievement, "category">) => TIME.includes(a.category);

/** Wert mit Einheit, z. B. „12 Std. 30 Min.“ oder „7“ */
export const amount = (a: Pick<Achievement, "category">, n: number) => (isTime(a) ? formatPlaytime(n) : String(n));

/** Wie viel noch fehlt, z. B. „noch 3 Std.“ oder „noch 2 Spieltage“. Leer bei versteckten und freigeschalteten. */
export function remaining(a: Achievement): string {
  if (a.unlockedAt || a.category === "hidden") return "";
  const left = a.target - a.value;
  switch (a.category) {
    case "musicTotal":
    case "artist":
    case "album":
    case "musicGaming":
      return t("noch {time}", { time: formatPlaytime(Math.ceil(left / 60) * 60) });
    case "song":
      return tp(left, "noch {n}-mal hören", "noch {n}-mal hören");
    case "artists":
      return tp(left, "noch {n} Künstler", "noch {n} Künstler");
    case "musicStreak":
      return t("aktuell {n} von {total} Tagen am Stück", { n: a.value, total: a.target });
    case "game":
    case "total":
      // Angefangene Minuten aufrunden, damit nie „noch 0 Min.“ steht
      if (left > 0) return t("noch {time}", { time: formatPlaytime(Math.ceil(left / 60) * 60) });
      return tp(a.daysTarget - a.days, "noch {n} Spieltag", "noch {n} Spieltage");
    case "games":
      return tp(left, "noch {n} Spiel", "noch {n} Spiele");
    case "loyal":
      if (left > 0) return tp(left, "noch {n} Tag", "noch {n} Tage");
      return tp(a.daysTarget - a.days, "noch {n} Spieltag", "noch {n} Spieltage");
    case "days":
      return tp(left, "noch {n} Spieltag", "noch {n} Spieltage");
    case "afterwork":
    case "musicDays":
    case "appDays":
      return tp(left, "noch {n} Tag", "noch {n} Tage");
    case "weeks":
      return t("aktuell {n} von {total} Wochen in Folge", { n: a.value, total: a.target });
    case "genres":
    case "fresh":
    case "long":
    case "weekend":
    case "rediscover":
    case "library":
    case "perfect":
    case "musicMonths":
    case "albums":
    case "songs":
    case "areas":
    case "collection":
    case "quiz":
    case "quizPerfect":
    case "tasks":
    case "command":
    case "mods":
    case "wishes":
      return t("noch {n}", { n: left });
    case "sessions":
      return tp(left, "noch {n} Sitzung", "noch {n} Sitzungen");
    case "streak":
      return t("aktuell {n} von {total} Tagen am Stück", { n: a.value, total: a.target });
    case "launchers":
      return t("noch {n} Launcher", { n: left });
    case "completed":
      return tp(left, "noch {n} Spiel durchspielen", "noch {n} Spiele durchspielen");
  }
}

/** Die nächsten erreichbaren Erfolge: je Bereich nur die nächste Stufe, der größte Fortschritt zuerst. */
export function upcoming(list: Achievement[], count: number): Achievement[] {
  const all = [...CATEGORIES.games, ...CATEGORIES.music, ...CATEGORIES.app];
  const next = all.filter((c) => c !== "hidden").flatMap((c) => list.find((a) => a.category === c && !a.unlockedAt) ?? []);
  return next
    .filter((a) => a.percent > 0)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, count);
}

export type StatusFilter = "all" | "open" | "done";

/** Suche in Name und Beschreibung, Status und Seltenheit. Versteckte gesperrte findet die Textsuche nie. */
export function filterAchievements(list: Achievement[], query: string, status: StatusFilter, tier: AchievementTier | ""): Achievement[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((a) => {
    if (status !== "all" && (a.unlockedAt != null) !== (status === "done")) return false;
    if (tier && a.tier !== tier) return false;
    if (!words.length) return true;
    if (!a.name) return false;
    const text = `${a.name} ${a.description ?? ""} ${CATEGORY_LABEL[a.category]}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Freigeschaltete, neueste zuerst. */
export const unlockedByDate = (list: Achievement[]) =>
  list.filter((a) => a.unlockedAt).sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!));

export function parseShowcase(raw: string | undefined): string[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))].slice(0, MAX_SHOWCASE) : [];
  } catch {
    return [];
  }
}

/** Was das Dashboard zeigt: die ausgewählten, ohne Auswahl die neuesten. */
export function showcase(list: Achievement[], raw: string | undefined): Achievement[] {
  const chosen = parseShowcase(raw).flatMap((id) => list.find((a) => a.id === id && a.unlockedAt) ?? []);
  return chosen.length ? chosen : unlockedByDate(list).slice(0, MAX_SHOWCASE);
}

// ── Favoriten für den Mini-Modus ─────────────────────────────
// Eigene Auswahl neben der fürs Dashboard: höchstens drei, dafür auch noch offene Erfolge.

export const PIN_SETTING = "achievements.pinned";
export const MAX_PINS = 3;

export function parsePins(raw: string | undefined): string[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))].slice(0, MAX_PINS) : [];
  } catch {
    return [];
  }
}

/** An- oder abpinnen. `null` = schon drei sichtbare. Was gerade ausgeblendet ist (Modul aus), macht notfalls Platz. */
export function togglePin(pins: string[], id: string, visible: string[]): string[] | null {
  if (pins.includes(id)) return pins.filter((p) => p !== id);
  if (pins.length < MAX_PINS) return [...pins, id];
  const hidden = pins.find((p) => !visible.includes(p));
  return hidden ? [...pins.filter((p) => p !== hidden), id] : null;
}
