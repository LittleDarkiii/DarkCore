// Spielprofil → „Automatisierungen“: welche COMMAND-Aktionen bei Start und Ende dieses Spiels laufen.
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Play, Plus, Square, Workflow } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { useCommand } from "../../lib/store/command";
import type { CommandAction, CommandTrigger, Game, TriggerEvent } from "../../lib/types";
import { actionIcon } from "./meta";
import "./command.css";
import { t } from "../../lib/i18n";

/** Gilt dieser Auslöser für dieses Spiel? (gleiche Regeln wie im Backend) */
export function triggerAppliesTo(item: CommandTrigger, game: Game): boolean {
  if (item.scope === "any") return true;
  if (item.scope === "game") return item.gameId === game.id;
  return !!item.category && game.categories.some((c) => c.toLowerCase() === item.category!.toLowerCase());
}

interface Entry {
  action: CommandAction;
  trigger: CommandTrigger;
}

function entriesFor(actions: CommandAction[], game: Game, event: TriggerEvent): Entry[] {
  return actions.flatMap((action) =>
    action.triggers.filter((item) => item.event === event && triggerAppliesTo(item, game)).map((trigger) => ({ action, trigger })),
  );
}

function scopeText(item: CommandTrigger): string {
  const base = item.scope === "game" ? t("nur dieses Spiel") : item.scope === "category" ? `Kategorie ${item.category}` : t("jedes Spiel");
  return item.event === "gameEnd" && item.minMinutes > 0 ? t("{base} · ab {minutes} Min.", { base, minutes: item.minMinutes }) : base;
}

export function GameAutomationsCard({ game, untrackable }: { game: Game; untrackable: boolean }) {
  const navigate = useNavigate();
  const { actions, init } = useCommand();

  useEffect(() => {
    void init();
  }, [init]);

  const columns: { event: TriggerEvent; title: string; icon: typeof Play }[] = [
    { event: "gameStart", title: t("Beim Spielstart"), icon: Play },
    { event: "gameEnd", title: t("Beim Spielende"), icon: Square },
  ];

  return (
    <Card
      title={t("Automatisierungen")}
      icon={<Workflow />}
      className="dc-profile-grid__wide"
      action={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => navigate(`/command?new=1&game=${game.id}`)}>
          {t("Automatisierung hinzufügen")}</Button>
      }
    >
      {untrackable && (
        <p className="dc-cmd-card__warn">
          <AlertTriangle /> {t("DARKCORE kann dieses Spiel nicht automatisch erkennen (Installationsordner oder Prozessname fehlt). Auslöser für dieses Spiel laufen deshalb nicht.")}</p>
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
                <p className="dc-muted">{t("Keine Aktion.")}</p>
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
                              {!action.enabled ? t(" · Aktion aus") : !trigger.enabled ? t(" · Auslöser aus") : ""}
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
