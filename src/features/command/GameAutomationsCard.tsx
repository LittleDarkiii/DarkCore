// Spielprofil → „Automatisierungen“: welche COMMAND-Aktionen bei Start und Ende dieses Spiels laufen.
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Play, Plus, Square, Workflow } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { useCommand } from "../../lib/store/command";
import type { CommandAction, CommandTrigger, Game, TriggerEvent } from "../../lib/types";
import { actionIcon } from "./meta";
import "./command.css";

/** Gilt dieser Auslöser für dieses Spiel? (gleiche Regeln wie im Backend) */
export function triggerAppliesTo(t: CommandTrigger, game: Game): boolean {
  if (t.scope === "any") return true;
  if (t.scope === "game") return t.gameId === game.id;
  return !!t.category && game.categories.some((c) => c.toLowerCase() === t.category!.toLowerCase());
}

interface Entry {
  action: CommandAction;
  trigger: CommandTrigger;
}

function entriesFor(actions: CommandAction[], game: Game, event: TriggerEvent): Entry[] {
  return actions.flatMap((action) =>
    action.triggers.filter((t) => t.event === event && triggerAppliesTo(t, game)).map((trigger) => ({ action, trigger })),
  );
}

function scopeText(t: CommandTrigger): string {
  const base = t.scope === "game" ? "nur dieses Spiel" : t.scope === "category" ? `Kategorie ${t.category}` : "jedes Spiel";
  return t.event === "gameEnd" && t.minMinutes > 0 ? `${base} · ab ${t.minMinutes} Min.` : base;
}

export function GameAutomationsCard({ game, untrackable }: { game: Game; untrackable: boolean }) {
  const navigate = useNavigate();
  const { actions, init } = useCommand();

  useEffect(() => {
    void init();
  }, [init]);

  const columns: { event: TriggerEvent; title: string; icon: typeof Play }[] = [
    { event: "gameStart", title: "Beim Spielstart", icon: Play },
    { event: "gameEnd", title: "Beim Spielende", icon: Square },
  ];

  return (
    <Card
      title="Automatisierungen"
      icon={<Workflow />}
      className="dc-profile-grid__wide"
      action={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => navigate(`/command?new=1&game=${game.id}`)}>
          Automatisierung hinzufügen
        </Button>
      }
    >
      {untrackable && (
        <p className="dc-cmd-card__warn">
          <AlertTriangle /> DARKCORE kann dieses Spiel nicht automatisch erkennen (Installationsordner oder Prozessname fehlt).
          Auslöser für dieses Spiel laufen deshalb nicht.
        </p>
      )}
      <div className="dc-cmd-auto">
        {columns.map((col) => {
          const entries = entriesFor(actions, game, col.event);
          return (
            <section key={col.event}>
              <h4>
                <col.icon /> {col.title}
              </h4>
              {entries.length === 0 ? (
                <p className="dc-muted">Keine Aktion.</p>
              ) : (
                <ul>
                  {entries.map(({ action, trigger }) => {
                    const Icon = actionIcon(action.icon);
                    const active = action.enabled && trigger.enabled;
                    return (
                      <li key={trigger.id}>
                        <button className={active ? "dc-cmd-auto__item" : "dc-cmd-auto__item is-off"} onClick={() => navigate(`/command?edit=${action.id}`)}>
                          <Icon />
                          <span>
                            <b>{action.name}</b>
                            <small>
                              {scopeText(trigger)}
                              {!action.enabled ? " · Aktion aus" : !trigger.enabled ? " · Auslöser aus" : ""}
                            </small>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </Card>
  );
}
