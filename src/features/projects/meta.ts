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
import { LOCALE, t } from "../../lib/i18n";

export const KIND_INFO: Record<ProjectKind, { label: string; icon: LucideIcon }> = {
  modding: { label: t("Modding"), icon: Wrench },
  content: { label: t("Content"), icon: Clapperboard },
  dev: { label: t("Entwicklung"), icon: Code2 },
  other: { label: t("Sonstiges"), icon: FolderKanban },
};

/** Status – jeder mit eigener Farbe (siehe projects.css, .is-st-…) UND Symbol, damit er nie nur an der Farbe hängt. */
export const STATUS_INFO: Record<ProjectStatus, { label: string; icon: LucideIcon; hint: string }> = {
  idea: { label: t("Idee"), icon: Lightbulb, hint: t("Noch nicht angefangen") },
  active: { label: t("Aktiv"), icon: PlayCircle, hint: t("Du arbeitest gerade daran") },
  paused: { label: t("Pausiert"), icon: PauseCircle, hint: t("Liegt gerade auf Eis") },
  done: { label: t("Fertig"), icon: CheckCircle2, hint: t("Abgeschlossen") },
};
export const STATUSES: ProjectStatus[] = ["idea", "active", "paused", "done"];

/** Spalten – Farbe in projects.css (.is-col-…), dazu immer Symbol und Text. */
export const COLUMN_INFO: Record<TaskStatus, { label: string; icon: LucideIcon }> = {
  todo: { label: t("Offen"), icon: CircleDashed },
  doing: { label: t("In Arbeit"), icon: LoaderCircle },
  done: { label: t("Erledigt"), icon: CheckCircle2 },
};
export const COLUMNS: TaskStatus[] = ["todo", "doing", "done"];

/** Prioritäten – Farbe in projects.css (.is-pr-…), dazu immer Symbol und Text. Reihenfolge: hoch → niedrig. */
export const PRIORITY_INFO: Record<TaskPriority, { label: string; icon: LucideIcon }> = {
  high: { label: t("Hoch"), icon: ChevronsUp },
  normal: { label: t("Normal"), icon: Equal },
  low: { label: t("Niedrig"), icon: ChevronDown },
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

const dueFmt = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });

export function dueText(due: string, today = todayKey()): string {
  const state = dueState(due, today);
  if (state === "today") return t("heute");
  const label = dueFmt.format(new Date(`${due}T00:00:00`));
  return state === "overdue" ? t("überfällig · {label}", { label }) : label;
}
