// Project Manager: Beschriftungen, Symbole und Farben.
import type { LucideIcon } from "lucide-react";
import { Clapperboard, Code2, FolderKanban, Wrench } from "lucide-react";
import type { ProjectKind, ProjectStatus, TaskPriority, TaskStatus } from "../../lib/types";

export const KIND_INFO: Record<ProjectKind, { label: string; icon: LucideIcon }> = {
  modding: { label: "Modding", icon: Wrench },
  content: { label: "Content", icon: Clapperboard },
  dev: { label: "Entwicklung", icon: Code2 },
  other: { label: "Sonstiges", icon: FolderKanban },
};

export const STATUS_INFO: Record<ProjectStatus, { label: string }> = {
  idea: { label: "Idee" },
  active: { label: "Aktiv" },
  paused: { label: "Pausiert" },
  done: { label: "Fertig" },
};

export const COLUMN_INFO: Record<TaskStatus, { label: string }> = {
  todo: { label: "Offen" },
  doing: { label: "In Arbeit" },
  done: { label: "Erledigt" },
};
export const COLUMNS: TaskStatus[] = ["todo", "doing", "done"];

export const PRIORITY_INFO: Record<TaskPriority, { label: string }> = {
  low: { label: "Niedrig" },
  normal: { label: "Normal" },
  high: { label: "Hoch" },
};

/** Projektfarben – kräftig genug für Schwarz, gut unterscheidbar. */
export const PROJECT_COLORS = ["#E04444", "#F5A524", "#3ECF8E", "#4A90DA", "#9B6BF2", "#E85D9C", "#2EC4C9", "#A0A0A0"];

/** Heutiges Datum als JJJJ-MM-TT (lokale Zeit). */
export function todayKey(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export type DueState = "overdue" | "today" | "soon" | "later";

/** Wie dringend ist ein Fälligkeitsdatum? („soon“ = in den nächsten 3 Tagen) */
export function dueState(due: string, today = todayKey()): DueState {
  if (due < today) return "overdue";
  if (due === today) return "today";
  const diff = (Date.parse(`${due}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86_400_000;
  return diff <= 3 ? "soon" : "later";
}

const dueFmt = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short" });

export function dueText(due: string, today = todayKey()): string {
  const state = dueState(due, today);
  if (state === "today") return "heute";
  const label = dueFmt.format(new Date(`${due}T00:00:00`));
  return state === "overdue" ? `überfällig · ${label}` : label;
}
