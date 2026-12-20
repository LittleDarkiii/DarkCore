// Ziele & Serien: Wochen-/Tagesziel für die Spielzeit und Serien. Auf der Statistik-Seite und als Dashboard-Widget.
import { useState } from "react";
import { Flame, Pencil, Target } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { formatPlaytime } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { nextStreak, useAchievements } from "../../lib/store/achievements";
import { useSettings } from "../../lib/store/settings";
import type { Stats } from "../../lib/types";
import { GOAL_KEYS, goalProgress, parseGoals, type GoalKind, type GoalProgress } from "./goals";

export function GoalsCard({ stats }: { stats: Stats }) {
  const [editing, setEditing] = useState(false);
  return (
    <Card
      title={t("Ziele & Serien")}
      icon={<Target />}
      action={
        <button className="dc-iconbtn" title={t("Ziele einstellen")} aria-label={t("Ziele einstellen")} onClick={() => setEditing((v) => !v)}>
          <Pencil />
        </button>
      }
    >
      {editing ? <GoalEditor onDone={() => setEditing(false)} /> : <GoalsView stats={stats} onEdit={() => setEditing(true)} />}
    </Card>
  );
}

/** Anzeige (auch im Dashboard-Widget). */
export function GoalsView({ stats, onEdit, compact }: { stats: Stats; onEdit?: () => void; compact?: boolean }) {
  const values = useSettings((s) => s.values);
  const goals = parseGoals(values);
  const { weekly, daily } = goalProgress(stats, goals);
  const limit = goals.kind === "limit";
  // Wer weniger spielen will, bekommt keine Anreize zum Weiterspielen
  const next = nextStreak(useAchievements((s) => s.list));

  return (
    <div className={compact ? "dc-goals is-compact" : "dc-goals"}>
      <div className="dc-goals__streak">
        <Flame />
        <div>
          <b>{tp(stats.currentStreak, "{n} Tag am Stück", "{n} Tage am Stück")}</b>
          <span>{t("Rekord: {n}", { n: tp(stats.longestStreak, "{n} Tag", "{n} Tage") })}</span>
          {next && !limit && <span>{tp(next.days, "Noch {n} Tag bis „{name}“", "Noch {n} Tage bis „{name}“", { name: next.name })}</span>}
        </div>
      </div>
      {weekly && <GoalBar label={limit ? t("Wochengrenze") : t("Wochenziel")} p={weekly} limit={limit} unit="week" />}
      {daily && <GoalBar label={limit ? t("Tagesgrenze") : t("Tagesziel")} p={daily} limit={limit} unit="day" />}
      {!weekly && !daily && (
        <p className="dc-goals__empty">
          {t("Noch kein Ziel gesetzt. Lege ein Wochen- oder Tagesziel fest – oder eine Grenze, wenn du weniger spielen willst.")}
          {onEdit && (
            <Button size="sm" variant="secondary" icon={<Target />} onClick={onEdit}>
              {t("Ziel festlegen")}
            </Button>
          )}
        </p>
      )}
    </div>
  );
}

function GoalBar({ label, p, limit, unit }: { label: string; p: GoalProgress; limit: boolean; unit: "week" | "day" }) {
  const over = limit && !p.met;
  const state = over ? "is-over" : p.met && !limit ? "is-met" : "";
  const streak =
    p.streak > 0
      ? unit === "week"
        ? tp(p.streak, "{n} Woche am Stück im Ziel", "{n} Wochen am Stück im Ziel")
        : tp(p.streak, "{n} Tag am Stück im Ziel", "{n} Tage am Stück im Ziel")
      : null;
  return (
    <div className={`dc-goal ${state}`}>
      <div className="dc-goal__head">
        <span>{label}</span>
        <b>
          {formatPlaytime(p.secs)} <small>/ {formatPlaytime(p.goal)}</small>
        </b>
      </div>
      <div
        className="dc-goal__bar"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, p.percent)}
      >
        <span style={{ width: `${Math.min(100, p.percent)}%` }} />
      </div>
      <div className="dc-goal__foot">
        <span>
          {limit
            ? over
              ? t("Grenze überschritten")
              : t("Noch {rest} frei", { rest: formatPlaytime(p.goal - p.secs) })
            : p.met
              ? t("Erreicht ✓")
              : t("Noch {rest}", { rest: formatPlaytime(p.goal - p.secs) })}
        </span>
        {streak && <span>{streak}</span>}
      </div>
    </div>
  );
}

function GoalEditor({ onDone }: { onDone: () => void }) {
  const { values, set } = useSettings();
  const [weekly, setWeekly] = useState(values[GOAL_KEYS.weeklyHours] ?? "");
  const [daily, setDaily] = useState(values[GOAL_KEYS.dailyMinutes] ?? "");
  const [kind, setKind] = useState<GoalKind>(values[GOAL_KEYS.kind] === "limit" ? "limit" : "target");

  const save = () => {
    void set(GOAL_KEYS.weeklyHours, weekly.trim());
    void set(GOAL_KEYS.dailyMinutes, daily.trim());
    void set(GOAL_KEYS.kind, kind);
    onDone();
  };

  return (
    <form
      className="dc-goals__edit"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="dc-segmented" role="radiogroup" aria-label={t("Art")}>
        {(
          [
            ["target", t("Ziel: mindestens")],
            ["limit", t("Grenze: höchstens")],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={kind === id} className={kind === id ? "is-active" : undefined} onClick={() => setKind(id)}>
            {label}
          </button>
        ))}
      </div>
      <label>
        <span>{t("Pro Woche (Stunden)")}</span>
        <input className="dc-input" inputMode="decimal" placeholder={t("z. B. 10 – leer = aus")} value={weekly} onChange={(e) => setWeekly(e.target.value)} />
      </label>
      <label>
        <span>{t("Pro Tag (Minuten)")}</span>
        <input className="dc-input" inputMode="numeric" placeholder={t("z. B. 60 – leer = aus")} value={daily} onChange={(e) => setDaily(e.target.value)} />
      </label>
      <div className="dc-row-gap">
        <Button size="sm" type="submit">
          {t("Speichern")}
        </Button>
        <Button size="sm" variant="secondary" type="button" onClick={onDone}>
          {t("Abbrechen")}
        </Button>
      </div>
    </form>
  );
}
