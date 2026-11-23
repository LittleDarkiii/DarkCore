// COMMAND: Verlauf aller Ausführungen (die letzten 500) mit nachvollziehbaren Fehlern.
import { useState } from "react";
import { ChevronDown, History, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, EmptyState } from "../../components/ui";
import { formatDateTime, formatDuration } from "../../lib/format";
import { useCommand } from "../../lib/store/command";
import type { CommandRun } from "../../lib/types";
import { StatusPill } from "./ActionCard";

const TRIGGER_TEXT: Record<CommandRun["trigger"], string> = {
  manual: "Manuell",
  gameStart: "Spielstart",
  gameEnd: "Spielende",
};

export const triggerText = (run: Pick<CommandRun, "trigger" | "triggerDetail">): string =>
  run.triggerDetail ? `${TRIGGER_TEXT[run.trigger] ?? run.trigger} · ${run.triggerDetail}` : (TRIGGER_TEXT[run.trigger] ?? run.trigger);

function duration(run: CommandRun): string {
  if (!run.finishedAt) return "–";
  const secs = Math.max(0, Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000));
  return secs < 60 ? `${secs} s` : formatDuration(secs);
}

export function RunHistory() {
  const { runs, clearRuns } = useCommand();
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const shown = onlyErrors ? runs.filter((r) => r.status === "failed" || r.status === "partial") : runs;

  if (runs.length === 0) {
    return (
      <EmptyState
        icon={<History />}
        title="Noch keine Ausführungen"
        text="Sobald eine Aktion läuft – von Hand oder automatisch –, erscheint sie hier mit Ergebnis und eventuellen Fehlern."
      />
    );
  }

  return (
    <div className="dc-cmd-history">
      <div className="dc-cmd-history__bar">
        <div className="dc-segmented" role="tablist" aria-label="Filter">
          <button role="tab" aria-selected={!onlyErrors} className={!onlyErrors ? "is-active" : undefined} onClick={() => setOnlyErrors(false)}>
            Alle ({runs.length})
          </button>
          <button role="tab" aria-selected={onlyErrors} className={onlyErrors ? "is-active" : undefined} onClick={() => setOnlyErrors(true)}>
            Nur mit Fehlern
          </button>
        </div>
        <span className="dc-muted">Es werden die letzten 500 Ausführungen aufbewahrt.</span>
        <Button variant="ghost" size="sm" icon={<Trash2 />} onClick={() => setConfirm(true)}>
          Verlauf leeren
        </Button>
      </div>

      <ul className="dc-cmd-runs">
        {shown.map((r) => {
          const expandable = r.errors.length > 0;
          const isOpen = open === r.id;
          return (
            <li key={r.id} className={isOpen ? "is-open" : undefined}>
              <button className="dc-cmd-run" onClick={() => expandable && setOpen(isOpen ? null : r.id)} aria-expanded={expandable ? isOpen : undefined}>
                <StatusPill status={r.status} />
                <span className="dc-cmd-run__name">{r.actionName}</span>
                <span className="dc-cmd-run__meta">{triggerText(r)}</span>
                <span className="dc-cmd-run__meta">{formatDateTime(r.startedAt)}</span>
                <span className="dc-cmd-run__meta">{duration(r)}</span>
                <span className="dc-cmd-run__meta">
                  {r.stepsOk} / {r.stepsTotal} Schritte
                </span>
                {expandable ? <ChevronDown className="dc-cmd-run__chev" /> : <span className="dc-cmd-run__chev" />}
              </button>
              {isOpen && (
                <ul className="dc-cmd-run__errors">
                  {r.errors.map((e, i) => (
                    <li key={i}>
                      <b>{e.step > 0 ? `Schritt ${e.step}: ${e.label}` : e.label}</b>
                      <span>{e.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={confirm}
        title="Verlauf leeren?"
        message="Alle abgeschlossenen Einträge werden gelöscht. Deine Aktionen bleiben erhalten."
        confirmLabel="Leeren"
        onConfirm={async () => {
          await clearRuns();
          setConfirm(false);
        }}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}
