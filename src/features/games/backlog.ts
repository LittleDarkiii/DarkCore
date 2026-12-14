// Backlog: was du noch spielen willst, gerade spielst, durchgespielt oder abgebrochen hast.
import { t } from "../../lib/i18n";
import type { BacklogStatus, Game } from "../../lib/types";

export const BACKLOG_STATUSES: { id: BacklogStatus; label: string; short: string }[] = [
  { id: "planned", label: t("Will ich spielen"), short: t("Geplant") },
  { id: "playing", label: t("Angefangen"), short: t("Angefangen") },
  { id: "completed", label: t("Durchgespielt"), short: t("Durchgespielt") },
  { id: "dropped", label: t("Abgebrochen"), short: t("Abgebrochen") },
];

export const backlogLabel = (s: BacklogStatus | null): string =>
  BACKLOG_STATUSES.find((x) => x.id === s)?.label ?? t("Nicht im Backlog");

/**
 * Spiele nach Status gruppieren.
 * - Angefangen: zuletzt gespielt zuerst
 * - Will ich spielen / Durchgespielt / Abgebrochen: zuletzt geändert zuerst
 */
export function groupBacklog(games: Game[]): Record<BacklogStatus, Game[]> {
  const groups: Record<BacklogStatus, Game[]> = { planned: [], playing: [], completed: [], dropped: [] };
  for (const g of games) if (g.backlogStatus && g.backlogStatus in groups) groups[g.backlogStatus].push(g);
  const changed = (a: Game, b: Game) => (b.backlogUpdatedAt ?? "").localeCompare(a.backlogUpdatedAt ?? "") || a.name.localeCompare(b.name);
  groups.playing.sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "") || changed(a, b));
  groups.planned.sort(changed);
  groups.completed.sort(changed);
  groups.dropped.sort(changed);
  return groups;
}

/** Anteil durchgespielter Spiele am Backlog (ohne Abgebrochene), in Prozent. */
export function completionRate(groups: Record<BacklogStatus, Game[]>): number | null {
  const total = groups.planned.length + groups.playing.length + groups.completed.length;
  return total ? Math.round((groups.completed.length / total) * 100) : null;
}

/** Fortschritt auf 0–100 begrenzen und auf ganze Zahlen runden. */
export const clampProgress = (p: number): number => Math.max(0, Math.min(100, Math.round(p)));
