// Project Manager: Beschriftungen, Symbole und Farben.
import type { LucideIcon } from "lucide-react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronsUp,
  CircleDashed,
  Clapperboard,
  Code2,
  Equal,
  FolderKanban,
  Lightbulb,
  LoaderCircle,
  PauseCircle,
  PlayCircle,
  Wrench,
} from "lucide-react";
import type { ProjectKind, ProjectStatus, TaskPriority, TaskStatus } from "../../lib/types";

export const KIND_INFO: Record<ProjectKind, { label: string; icon: LucideIcon }> = {
  modding: { label: "Modding", icon: Wrench },
  content: { label: "Content", icon: Clapperboard },
  dev: { label: "Entwicklung", icon: Code2 },
  other: { label: "Sonstiges", icon: FolderKanban },
};

/** Status – jeder mit eigener Farbe (siehe projects.css, .is-st-…) UND Symbol, damit er nie nur an der Farbe hängt. */
export const STATUS_INFO: Record<ProjectStatus, { label: string; icon: LucideIcon; hint: string }> = {
  idea: { label: "Idee", icon: Lightbulb, hint: "Noch nicht angefangen" },
  active: { label: "Aktiv", icon: PlayCircle, hint: "Du arbeitest gerade daran" },
  paused: { label: "Pausiert", icon: PauseCircle, hint: "Liegt gerade auf Eis" },
  done: { label: "Fertig", icon: CheckCircle2, hint: "Abgeschlossen" },
};
export const STATUSES: ProjectStatus[] = ["idea", "active", "paused", "done"];

/** Spalten – Farbe in projects.css (.is-col-…), dazu immer Symbol und Text. */
export const COLUMN_INFO: Record<TaskStatus, { label: string; icon: LucideIcon }> = {
  todo: { label: "Offen", icon: CircleDashed },
  doing: { label: "In Arbeit", icon: LoaderCircle },
  done: { label: "Erledigt", icon: CheckCircle2 },
};
export const COLUMNS: TaskStatus[] = ["todo", "doing", "done"];

/** Prioritäten – Farbe in projects.css (.is-pr-…), dazu immer Symbol und Text. Reihenfolge: hoch → niedrig. */
export const PRIORITY_INFO: Record<TaskPriority, { label: string; icon: LucideIcon }> = {
  high: { label: "Hoch", icon: ChevronsUp },
  normal: { label: "Normal", icon: Equal },
  low: { label: "Niedrig", icon: ChevronDown },
};
export const PRIORITIES: TaskPriority[] = ["high", "normal", "low"];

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
