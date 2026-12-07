// Project Manager: Aufgaben nach Priorität, Fälligkeit und Label filtern (ohne Oberfläche, testbar).
import type { ProjectTask, TaskPriority } from "../../lib/types";
import { todayKey } from "./meta";
import { daysUntil } from "./overview";

export type DueFilter = "all" | "overdue" | "week" | "dated" | "none";

export interface TaskFilter {
  priority: TaskPriority | "all";
  due: DueFilter;
  /** Label-ID oder alle */
  label: number | "all";
}

export const NO_FILTER: TaskFilter = { priority: "all", due: "all", label: "all" };

export const DUE_FILTERS: { id: DueFilter; label: string }[] = [
  { id: "all", label: "Jede Fälligkeit" },
  { id: "overdue", label: "Überfällig" },
  { id: "week", label: "Nächste 7 Tage" },
  { id: "dated", label: "Mit Datum" },
  { id: "none", label: "Ohne Datum" },
];

export const isFiltered = (f: TaskFilter) => f.priority !== "all" || f.due !== "all" || f.label !== "all";

export function matchesTask(t: ProjectTask, f: TaskFilter, today = todayKey()): boolean {
  if (f.priority !== "all" && t.priority !== f.priority) return false;
  if (f.label !== "all" && !t.labels.includes(f.label)) return false;
  const open = t.status !== "done";
  switch (f.due) {
    case "overdue":
      return open && t.dueDate !== null && t.dueDate < today;
    case "week":
      return open && t.dueDate !== null && daysUntil(t.dueDate, today) >= 0 && daysUntil(t.dueDate, today) <= 7;
    case "dated":
      return t.dueDate !== null;
    case "none":
      return t.dueDate === null;
    default:
      return true;
  }
}

/** „2/5“ – erledigte und alle Punkte der Checkliste */
export function checklistProgress(t: Pick<ProjectTask, "checklist">): [number, number] {
  return [t.checklist.filter((c) => c.done).length, t.checklist.length];
}
