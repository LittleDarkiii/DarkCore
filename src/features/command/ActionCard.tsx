// COMMAND: Karte einer Aktion – Starten, Status, Bearbeiten, Ein/Aus, Löschen.
import { CheckCircle2, CircleAlert, Pencil, Play, ShieldAlert, Square, Trash2, XCircle, Zap } from "lucide-react";
import { Button, Toggle } from "../../components/ui";
import { formatRelative } from "../../lib/format";
import { STATUS_TEXT, useCommand } from "../../lib/store/command";
import type { ActiveRun, CommandAction, RunStatus } from "../../lib/types";
import { actionIcon, stepLabel, type LabelContext } from "./meta";
import { triggerSummary } from "./TriggerEditor";
import { t, tp } from "../../lib/i18n";

export function StatusPill({ status }: { status: RunStatus }) {
  const Icon = status === "ok" ? CheckCircle2 : status === "partial" ? CircleAlert : status === "failed" ? XCircle : Play;
  return (
    <span className={`dc-cmd-pill is-${status}`}>
      <Icon />
      {STATUS_TEXT[status]}
    </span>
  );
}

/** Fortschritt einer laufenden Ausführung mit „Stoppen“. */
export function RunProgress({ run, compact }: { run: ActiveRun; compact?: boolean }) {
  const cancel = useCommand((s) => s.cancel);
  const pct = run.stepsTotal > 0 ? Math.min(100, Math.round((Math.max(run.step - 1, 0) / run.stepsTotal) * 100)) : 0;
  return (
    <div className={compact ? "dc-cmd-progress is-compact" : "dc-cmd-progress"}>
      <div className="dc-cmd-progress__text">
        <span>
          {t("Schritt {step} / {stepsTotal} · {label}", { step: Math.max(run.step, 1), stepsTotal: run.stepsTotal, label: run.label })}
        </span>
        <button className="dc-iconbtn" title={t("Stoppen")} onClick={() => void cancel(run.runId)}>
          <Square />
        </button>
      </div>
      <div className="dc-cmd-progress__bar">
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

interface Props {
  action: CommandAction;
  ctx: LabelContext;
  onEdit: () => void;
  onDelete: () => void;
}

export function ActionCard({ action, ctx, onEdit, onDelete }: Props) {
  const { run, setEnabled } = useCommand();
  const active = useCommand((s) => s.active.find((r) => r.actionId === action.id));
  const last = useCommand((s) => s.lastStatus[action.id]);
  const Icon = actionIcon(action.icon);
  const blocked = action.scriptApprovals.some((a) => a === "missing" || a === "changed");
  const preview = action.steps.slice(0, 3).map((s) => stepLabel(s, ctx));

  return (
    <article className={["dc-cmd-card", !action.enabled && "is-off", active && "is-running"].filter(Boolean).join(" ")}>
      <header className="dc-cmd-card__head">
        <span className="dc-cmd-card__icon">
          <Icon />
        </span>
        <div className="dc-cmd-card__title">
          <h3>{action.name}</h3>
          <span>
            {tp(action.steps.length, "{n} Schritt", "{n} Schritte")} ·{" "}
            {action.onError === "stop" ? t("bricht bei Fehler ab") : t("macht bei Fehler weiter")}
          </span>
        </div>
        <Toggle checked={action.enabled} onChange={(v) => void setEnabled(action.id, v)} label={t("{name} aktiv", { name: action.name })} hideLabel />
      </header>

      {action.description && <p className="dc-cmd-card__desc">{action.description}</p>}

      <ol className="dc-cmd-card__steps">
        {preview.map((label, i) => (
          <li key={i}>{label}</li>
        ))}
        {action.steps.length > 3 && <li className="is-more">+ {action.steps.length - 3} weitere</li>}
      </ol>

      {action.triggers.length > 0 && (
        <ul className="dc-cmd-card__triggers" aria-label={t("Auslöser")}>
          {action.triggers.map((item) => (
            <li key={item.id} className={item.enabled ? undefined : "is-off"} title={item.enabled ? t("Auslöser aktiv") : t("Auslöser ausgeschaltet")}>
              <Zap />
              {triggerSummary(item, ctx.games)}
            </li>
          ))}
        </ul>
      )}

      {blocked && (
        <p className="dc-cmd-card__warn">
          <ShieldAlert /> {t("Ein Skript braucht deine Freigabe – sonst schlägt dieser Schritt fehl.")}</p>
      )}

      {active ? (
        <RunProgress run={active} />
      ) : (
        <footer className="dc-cmd-card__foot">
          <Button size="sm" icon={<Play />} onClick={() => void run(action.id)} disabled={!action.enabled}>
            {t("Ausführen")}</Button>
          {last && (
            <span className="dc-cmd-card__last" title={t("Zuletzt: {STATUSTEXT}", { STATUSTEXT: STATUS_TEXT[last.status] })}>
              <StatusPill status={last.status} />
              {formatRelative(last.at)}
            </span>
          )}
          <span className="dc-cmd-card__tools">
            <button className="dc-iconbtn" title={t("Bearbeiten")} onClick={onEdit}>
              <Pencil />
            </button>
            <button className="dc-iconbtn" title={t("Löschen")} onClick={onDelete}>
              <Trash2 />
            </button>
          </span>
        </footer>
      )}
    </article>
  );
}
