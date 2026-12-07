// Project Manager: Projektliste filtern, suchen, sortieren und Fortschritt berechnen (ohne Oberfläche, testbar).
import type { ProjectStatus, ProjectSummary } from "../../lib/types";
import { todayKey } from "./meta";
import { t } from "../../lib/i18n";

export type ProjectFilter = "open" | ProjectStatus | "all" | "archive";
export type ProjectSort = "recent" | "name" | "deadline" | "progress";

export const SORTS: { id: ProjectSort; label: string }[] = [
  { id: "recent", label: t("Zuletzt bearbeitet") },
  { id: "name", label: t("Name A–Z") },
  { id: "deadline", label: t("Deadline") },
  { id: "progress", label: t("Fortschritt") },
];

/** Fortschritt in Prozent: erledigte Aufgaben (gibt es keine, dann Meilensteine). */
export function progressOf(p: Pick<ProjectSummary, "tasksTodo" | "tasksDoing" | "tasksDone" | "milestonesTotal" | "milestonesDone">): number {
  const tasks = p.tasksTodo + p.tasksDoing + p.tasksDone;
  if (tasks > 0) return Math.round((p.tasksDone / tasks) * 100);
  if (p.milestonesTotal > 0) return Math.round((p.milestonesDone / p.milestonesTotal) * 100);
  return 0;
}

/** Archivierte Projekte stehen nur im Archiv; alle anderen Filter zeigen nur nicht archivierte. */
export function matchesFilter(p: ProjectSummary, f: ProjectFilter): boolean {
  if (f === "archive") return p.archived;
  if (p.archived) return false;
  if (f === "all") return true;
  if (f === "open") return p.status === "active";
  return p.status === f;
}

export function matchesQuery(p: ProjectSummary, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
}

export function sortProjects(list: ProjectSummary[], sort: ProjectSort): ProjectSummary[] {
  const out = [...list];
  switch (sort) {
    case "name":
      return out.sort((a, b) => a.name.localeCompare(b.name, "de", { sensitivity: "base" }));
    case "deadline":
      // ohne Deadline zuletzt
      return out.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.name.localeCompare(b.name, "de"));
    case "progress":
      return out.sort((a, b) => progressOf(b) - progressOf(a) || a.name.localeCompare(b.name, "de"));
    default:
      return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id);
  }
}

/** Tage bis zur Deadline (negativ = überschritten). */
export function daysUntil(day: string, today = todayKey()): number {
  return Math.round((Date.parse(`${day}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86_400_000);
}

/** „noch 12 Tage“, „heute“, „morgen“, „3 Tage überfällig“ */
export function deadlineText(day: string, today = todayKey()): string {
  const d = daysUntil(day, today);
  if (d === 0) return t("heute");
  if (d === 1) return "morgen";
  if (d > 1) return t("noch {d} Tage", { d });
  return d === -1 ? t("1 Tag überfällig") : t("{value} Tage überfällig", { value: -d });
}
