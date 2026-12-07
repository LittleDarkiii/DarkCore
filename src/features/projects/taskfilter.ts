// Project Manager: Aufgaben nach Priorität, Fälligkeit und Label filtern (ohne Oberfläche, testbar).
import type { ProjectTask, TaskPriority } from "../../lib/types";
import { todayKey } from "./meta";
import { daysUntil } from "./overview";
import { t } from "../../lib/i18n";

export type DueFilter = "all" | "overdue" | "week" | "dated" | "none";

export interface TaskFilter {
  priority: TaskPriority | "all";
  due: DueFilter;
  /** Label-ID oder alle */
  label: number | "all";
}

export const NO_FILTER: TaskFilter = { priority: "all", due: "all", label: "all" };

export const DUE_FILTERS: { id: DueFilter; label: string }[] = [
  { id: "all", label: t("Jede Fälligkeit") },
  { id: "overdue", label: t("Überfällig") },
  { id: "week", label: t("Nächste 7 Tage") },
  { id: "dated", label: t("Mit Datum") },
  { id: "none", label: t("Ohne Datum") },
];

export const isFiltered = (f: TaskFilter) => f.priority !== "all" || f.due !== "all" || f.label !== "all";

export function matchesTask(task: ProjectTask, f: TaskFilter, today = todayKey()): boolean {
  if (f.priority !== "all" && task.priority !== f.priority) return false;
  if (f.label !== "all" && !task.labels.includes(f.label)) return false;
  const open = task.status !== "done";
  switch (f.due) {
    case "overdue":
      return open && task.dueDate !== null && task.dueDate < today;
    case "week":
      return open && task.dueDate !== null && daysUntil(task.dueDate, today) >= 0 && daysUntil(task.dueDate, today) <= 7;
    case "dated":
      return task.dueDate !== null;
    case "none":
      return task.dueDate === null;
    default:
      return true;
  }
}

/** „2/5“ – erledigte und alle Punkte der Checkliste */
export function checklistProgress(task: Pick<ProjectTask, "checklist">): [number, number] {
  return [task.checklist.filter((c) => c.done).length, task.checklist.length];
}
