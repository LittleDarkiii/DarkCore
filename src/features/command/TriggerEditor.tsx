// COMMAND: Auslöser einer Aktion – automatisch beim Spielstart oder Spielende.
import { Flag, Play, Plus, Square, Trash2 } from "lucide-react";
import { Button, Toggle } from "../../components/ui";
import type { CommandTriggerInput, Game, TriggerEvent, TriggerScope } from "../../lib/types";
import { t } from "../../lib/i18n";

export const MAX_TRIGGERS = 20;

export const newTrigger = (event: TriggerEvent = "gameStart"): CommandTriggerInput => ({
  event,
  scope: "game",
  gameId: null,
  category: null,
  minMinutes: 0,
  enabled: true,
});

/** Kurzbeschreibung, z. B. „Spielende · VALORANT · ab 30 Min.“ */
export function triggerSummary(item: CommandTriggerInput, games: Game[]): string {
  const when = item.event === "gameStart" ? "Spielstart" : "Spielende";
  const what =
    item.scope === "game"
      ? (games.find((g) => g.id === item.gameId)?.name ?? "–")
      : item.scope === "category"
        ? t("Kategorie {value}", { value: item.category ?? "–" })
        : t("jedes Spiel");
  const min = item.event === "gameEnd" && item.minMinutes > 0 ? t(" · ab {minutes} Min.", { minutes: item.minMinutes }) : "";
  return `${when} · ${what}${min}`;
}

interface Props {
  triggers: CommandTriggerInput[];
  games: Game[];
  onChange: (triggers: CommandTriggerInput[]) => void;
}

export function TriggerEditor({ triggers, games, onChange }: Props) {
  const categories = [...new Set(games.flatMap((g) => g.categories))].sort((a, b) => a.localeCompare(b, "de"));
  const sortedGames = [...games].sort((a, b) => a.name.localeCompare(b.name, "de"));
  const update = (i: number, patch: Partial<CommandTriggerInput>) =>
    onChange(triggers.map((item, j) => (j === i ? { ...item, ...patch } : item)));

  return (
    <div className="dc-cmd-triggers">
      <div className="dc-cmd-steps__head">
        <h4>
          {t("Automatisch ausführen")}{" "}<span>optional</span>
        </h4>
        <span className="dc-muted">
          {t("DARKCORE erkennt laufende Spiele alle 15 Sekunden. Wird DARKCORE erst während eines Spiels geöffnet, laufen Start-Auslöser für dieses Spiel nicht.")}</span>
      </div>

      {triggers.map((item, i) => (
        <div key={i} className={item.enabled ? "dc-cmd-trigger" : "dc-cmd-trigger is-off"}>
          <span className="dc-cmd-trigger__icon">{item.event === "gameStart" ? <Play /> : <Square />}</span>
          <select
            className="dc-input dc-cmd-trigger__event"
            aria-label={t("Zeitpunkt")}
            value={item.event}
            onChange={(e) => update(i, { event: e.target.value as TriggerEvent, minMinutes: 0 })}
          >
            <option value="gameStart">{t("Beim Spielstart")}</option>
            <option value="gameEnd">{t("Beim Spielende")}</option>
          </select>
          <select
            className="dc-input dc-cmd-trigger__scope"
            aria-label={t("Für welche Spiele")}
            value={item.scope}
            onChange={(e) => update(i, { scope: e.target.value as TriggerScope, gameId: null, category: null })}
          >
            <option value="game">{t("von einem Spiel")}</option>
            <option value="category">{t("einer Kategorie")}</option>
            <option value="any">{t("jedes Spiels")}</option>
          </select>
          {item.scope === "game" && (
            <select className="dc-input dc-cmd-trigger__target" aria-label={t("Spiel")} value={item.gameId ?? ""} onChange={(e) => update(i, { gameId: Number(e.target.value) || null })}>
              <option value="">{t("Spiel wählen …")}</option>
              {sortedGames.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
          {item.scope === "category" && (
            <select className="dc-input dc-cmd-trigger__target" aria-label={t("Kategorie")} value={item.category ?? ""} onChange={(e) => update(i, { category: e.target.value || null })}>
              <option value="">{categories.length ? t("Kategorie wählen …") : t("Noch keine Kategorien")}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          {item.scope === "any" && <span className="dc-cmd-trigger__target dc-cmd-trigger__note">{t("Jedes erkannte Spiel aus deiner Bibliothek")}</span>}
          {item.event === "gameEnd" ? (
            <label className="dc-cmd-trigger__min" title={t("Nur ausführen, wenn mindestens so lange gespielt wurde")}>
              ab
              <input
                className="dc-input"
                type="number"
                min={0}
                max={1440}
                value={item.minMinutes}
                onChange={(e) => update(i, { minMinutes: Math.max(0, Number.parseInt(e.target.value, 10) || 0) })}
              />
              {t("Min.")}</label>
          ) : (
            <span className="dc-cmd-trigger__min" />
          )}
          <span className="dc-cmd-trigger__toggle">
            <Toggle checked={item.enabled} onChange={(v) => update(i, { enabled: v })} label={t("Auslöser aktiv")} hideLabel />
          </span>
          <button className="dc-iconbtn dc-cmd-trigger__del" title={t("Auslöser entfernen")} onClick={() => onChange(triggers.filter((_, j) => j !== i))}>
            <Trash2 />
          </button>
        </div>
      ))}

      {triggers.length === 0 && (
        <p className="dc-cmd-triggers__empty">
          <Flag /> {t("Ohne Auslöser startest du die Aktion von Hand – auf dieser Seite oder im Dashboard-Widget.")}</p>
      )}

      <div className="dc-cmd-triggers__add">
        <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => onChange([...triggers, newTrigger("gameStart")])} disabled={triggers.length >= MAX_TRIGGERS}>
          {t("Beim Spielstart")}</Button>
        <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => onChange([...triggers, newTrigger("gameEnd")])} disabled={triggers.length >= MAX_TRIGGERS}>
          {t("Beim Spielende")}</Button>
      </div>
    </div>
  );
}
