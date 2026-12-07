// Dashboard-Widget COMMAND: aktive Aktionen mit einem Klick starten, letzter Status, Sprung zum Bereich.
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Play, Plus, Workflow } from "lucide-react";
import { Button, EmptyState } from "../../../components/ui";
import { RunProgress, StatusPill } from "../../command/ActionCard";
import { actionIcon } from "../../command/meta";
import { useCommand } from "../../../lib/store/command";
import "../../command/command.css";
import { t } from "../../../lib/i18n";

const MAX_SHOWN = 6;

export function CommandWidget() {
  const navigate = useNavigate();
  const { actions, active, lastStatus, loaded, init, run } = useCommand();

  useEffect(() => {
    void init();
  }, [init]);

  const enabled = actions.filter((a) => a.enabled);
  if (!loaded) return null;
  if (enabled.length === 0) {
    return (
      <EmptyState
        compact
        icon={<Workflow />}
        title={actions.length ? t("Alle Aktionen sind ausgeschaltet") : t("Noch keine Aktionen")}
        text={t("Bündle mehrere Schritte zu einer Aktion – z. B. Discord, Launcher und Spiel auf einmal starten.")}
        action={
          <Button size="sm" icon={<Plus />} onClick={() => navigate(actions.length ? "/command" : "/command?new=1")}>
            {actions.length ? t("COMMAND öffnen") : t("Aktion anlegen")}
          </Button>
        }
      />
    );
  }

  return (
    <div className="dc-cmd-widget">
      <ul>
        {enabled.slice(0, MAX_SHOWN).map((a) => {
          const Icon = actionIcon(a.icon);
          const running = active.find((r) => r.actionId === a.id);
          const last = lastStatus[a.id];
          return (
            <li key={a.id}>
              <span className="dc-cmd-widget__icon">
                <Icon />
              </span>
              <div className="dc-cmd-widget__main">
                <b>{a.name}</b>
                {running ? <RunProgress run={running} compact /> : last ? <StatusPill status={last.status} /> : <span className="dc-cmd-widget__never">{t("Noch nicht ausgeführt")}</span>}
              </div>
              {!running && (
                <button className="dc-cmd-widget__run" title={t("{name} ausführen", { name: a.name })} onClick={() => void run(a.id)}>
                  <Play />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button className="dc-cmd-widget__more" onClick={() => navigate("/command")}>
        {enabled.length > MAX_SHOWN ? t("Alle {length} Aktionen", { length: enabled.length }) : t("COMMAND öffnen")} <ArrowRight />
      </button>
    </div>
  );
}
