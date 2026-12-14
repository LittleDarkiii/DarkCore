// Ziele & Serien: Wochenziel und Tagesziel für die Spielzeit, dazu Serien (Wochen/Tage am Stück im Ziel).
// Zwei Arten: „Ziel“ (mindestens so viel spielen) oder „Grenze“ (höchstens so viel spielen).
// Alles wird aus den vorhandenen Statistiken berechnet – nichts Neues wird gespeichert außer den Zielwerten.
import type { Bucket, Stats } from "../../lib/types";

export const GOAL_KEYS = {
  weeklyHours: "goals.weeklyHours",
  dailyMinutes: "goals.dailyMinutes",
  kind: "goals.kind",
} as const;

export type GoalKind = "target" | "limit";

export interface GoalSettings {
  /** Sekunden pro Woche (0 = aus) */
  weekly: number;
  /** Sekunden pro Tag (0 = aus) */
  daily: number;
  kind: GoalKind;
}

const num = (raw: string | undefined) => {
  const n = Number((raw ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function parseGoals(values: Record<string, string | undefined>): GoalSettings {
  return {
    weekly: Math.round(Math.min(num(values[GOAL_KEYS.weeklyHours]), 168) * 3600),
    daily: Math.round(Math.min(num(values[GOAL_KEYS.dailyMinutes]), 1440) * 60),
    kind: values[GOAL_KEYS.kind] === "limit" ? "limit" : "target",
  };
}

/** Ist dieser Wert im Ziel? Ziel: erreicht. Grenze: nicht überschritten. */
export const withinGoal = (secs: number, goal: number, kind: GoalKind) => (kind === "limit" ? secs <= goal : secs >= goal);

/**
 * Serie: wie viele abgeschlossene Zeiträume am Stück (rückwärts ab dem letzten abgeschlossenen) im Ziel lagen.
 * Der laufende Zeitraum zählt dazu, wenn er das Ziel schon erfüllt – bei einer Grenze erst, wenn er vorbei ist.
 * `buckets` ist chronologisch, der letzte Eintrag ist der laufende Zeitraum.
 */
export function goalStreak(buckets: Bucket[], goal: number, kind: GoalKind): number {
  if (!goal || buckets.length === 0) return 0;
  const current = buckets[buckets.length - 1]!;
  let n = kind === "target" && withinGoal(current.secs, goal, kind) ? 1 : 0;
  for (let i = buckets.length - 2; i >= 0; i--) {
    if (!withinGoal(buckets[i]!.secs, goal, kind)) break;
    n++;
  }
  return n;
}

export interface GoalProgress {
  secs: number;
  goal: number;
  /** 0–100 (kann bei einer Grenze darüber liegen) */
  percent: number;
  met: boolean;
  streak: number;
}

export function goalProgress(stats: Stats, goals: GoalSettings): { weekly: GoalProgress | null; daily: GoalProgress | null } {
  const make = (secs: number, goal: number, buckets: Bucket[]): GoalProgress | null =>
    goal
      ? {
          secs,
          goal,
          percent: Math.round((secs / goal) * 100),
          met: withinGoal(secs, goal, goals.kind),
          streak: goalStreak(buckets, goal, goals.kind),
        }
      : null;
  return {
    weekly: make(stats.weekSecs, goals.weekly, stats.weekly),
    daily: make(stats.todaySecs, goals.daily, stats.daily),
  };
}
