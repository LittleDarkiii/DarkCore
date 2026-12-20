// Erfolge: reine Hilfsfunktionen (ohne React, testbar).
import { formatPlaytime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import type { Achievement, AchievementCategory, AchievementTier } from "../../lib/types";

/** Ausgewählte Lieblings-Erfolge (JSON-Liste von IDs) */
export const SHOWCASE_SETTING = "achievements.showcase";
export const MAX_SHOWCASE = 5;

export const CATEGORIES: AchievementCategory[] = ["game", "total", "games", "sessions", "streak", "launchers", "completed", "hidden"];

export const CATEGORY_LABEL: Record<AchievementCategory, string> = {
  game: t("Stunden in einem Spiel"),
  total: t("Stunden insgesamt"),
  games: t("Verschiedene Spiele"),
  sessions: t("Spielsitzungen"),
  streak: t("Tage in Folge"),
  launchers: t("Verschiedene Launcher"),
  completed: t("Durchgespielt"),
  hidden: t("Versteckte Erfolge"),
};

export const TIER_LABEL: Record<AchievementTier, string> = { bronze: t("Bronze"), silver: t("Silber"), gold: t("Gold"), core: "Core" };

/** Verlauf des Badges (hell, dunkel) – feste Farben, auch für den Bild-Export */
export const TIER_COLORS: Record<AchievementTier, [string, string]> = {
  bronze: ["#c98a5a", "#6e3f20"],
  silver: ["#b9c2cc", "#5b6570"],
  gold: ["#e6b94a", "#8a5f10"],
  core: ["#ff5555", "#8c1616"],
};

const isTime = (a: Pick<Achievement, "category">) => a.category === "game" || a.category === "total";

/** Wert mit Einheit, z. B. „12 Std. 30 Min.“ oder „7“ */
export const amount = (a: Pick<Achievement, "category">, n: number) => (isTime(a) ? formatPlaytime(n) : String(n));

/** Wie viel noch fehlt, z. B. „noch 3 Std.“ oder „noch 2 Spieltage“. Leer bei versteckten und freigeschalteten. */
export function remaining(a: Achievement): string {
  if (a.unlockedAt || a.category === "hidden") return "";
  const left = a.target - a.value;
  switch (a.category) {
    case "game":
    case "total":
      // Angefangene Minuten aufrunden, damit nie „noch 0 Min.“ steht
      if (left > 0) return t("noch {time}", { time: formatPlaytime(Math.ceil(left / 60) * 60) });
      return tp(a.daysTarget - a.days, "noch {n} Spieltag", "noch {n} Spieltage");
    case "games":
      return tp(left, "noch {n} Spiel", "noch {n} Spiele");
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
  const next = CATEGORIES.filter((c) => c !== "hidden").flatMap((c) => list.find((a) => a.category === c && !a.unlockedAt) ?? []);
  return next
    .filter((a) => a.percent > 0)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, count);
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
