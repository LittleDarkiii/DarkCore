// COMMAND: Auslöser einer Aktion – automatisch beim Spielstart oder Spielende.
import { Flag, Play, Plus, Square, Trash2 } from "lucide-react";
import { Button, Toggle } from "../../components/ui";
import type { CommandTriggerInput, Game, TriggerEvent, TriggerScope } from "../../lib/types";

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
export function triggerSummary(t: CommandTriggerInput, games: Game[]): string {
  const when = t.event === "gameStart" ? "Spielstart" : "Spielende";
  const what =
    t.scope === "game"
      ? (games.find((g) => g.id === t.gameId)?.name ?? "–")
      : t.scope === "category"
        ? `Kategorie ${t.category ?? "–"}`
        : "jedes Spiel";
  const min = t.event === "gameEnd" && t.minMinutes > 0 ? ` · ab ${t.minMinutes} Min.` : "";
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
    onChange(triggers.map((t, j) => (j === i ? { ...t, ...patch } : t)));

  return (
    <div className="dc-cmd-triggers">
      <div className="dc-cmd-steps__head">
        <h4>
          Automatisch ausführen <span>optional</span>
        </h4>
        <span className="dc-muted">
          DARKCORE erkennt laufende Spiele alle 15 Sekunden. Wird DARKCORE erst während eines Spiels geöffnet, laufen
          Start-Auslöser für dieses Spiel nicht.
        </span>
      </div>

      {triggers.map((t, i) => (
        <div key={i} className={t.enabled ? "dc-cmd-trigger" : "dc-cmd-trigger is-off"}>
          <span className="dc-cmd-trigger__icon">{t.event === "gameStart" ? <Play /> : <Square />}</span>
          <select
            className="dc-input dc-cmd-trigger__event"
            aria-label="Zeitpunkt"
            value={t.event}
            onChange={(e) => update(i, { event: e.target.value as TriggerEvent, minMinutes: 0 })}
          >
            <option value="gameStart">Beim Spielstart</option>
            <option value="gameEnd">Beim Spielende</option>
          </select>
          <select
            className="dc-input dc-cmd-trigger__scope"
            aria-label="Für welche Spiele"
            value={t.scope}
            onChange={(e) => update(i, { scope: e.target.value as TriggerScope, gameId: null, category: null })}
          >
            <option value="game">von einem Spiel</option>
            <option value="category">einer Kategorie</option>
            <option value="any">jedes Spiels</option>
          </select>
          {t.scope === "game" && (
            <select className="dc-input dc-cmd-trigger__target" aria-label="Spiel" value={t.gameId ?? ""} onChange={(e) => update(i, { gameId: Number(e.target.value) || null })}>
              <option value="">Spiel wählen …</option>
              {sortedGames.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
          {t.scope === "category" && (
            <select className="dc-input dc-cmd-trigger__target" aria-label="Kategorie" value={t.category ?? ""} onChange={(e) => update(i, { category: e.target.value || null })}>
              <option value="">{categories.length ? "Kategorie wählen …" : "Noch keine Kategorien"}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          {t.scope === "any" && <span className="dc-cmd-trigger__target dc-cmd-trigger__note">Jedes erkannte Spiel aus deiner Bibliothek</span>}
          {t.event === "gameEnd" ? (
            <label className="dc-cmd-trigger__min" title="Nur ausführen, wenn mindestens so lange gespielt wurde">
              ab
              <input
                className="dc-input"
                type="number"
                min={0}
                max={1440}
                value={t.minMinutes}
                onChange={(e) => update(i, { minMinutes: Math.max(0, Number.parseInt(e.target.value, 10) || 0) })}
              />
              Min.
            </label>
          ) : (
            <span className="dc-cmd-trigger__min" />
          )}
          <span className="dc-cmd-trigger__toggle">
            <Toggle checked={t.enabled} onChange={(v) => update(i, { enabled: v })} label="Auslöser aktiv" hideLabel />
          </span>
          <button className="dc-iconbtn dc-cmd-trigger__del" title="Auslöser entfernen" onClick={() => onChange(triggers.filter((_, j) => j !== i))}>
            <Trash2 />
          </button>
        </div>
      ))}

      {triggers.length === 0 && (
        <p className="dc-cmd-triggers__empty">
          <Flag /> Ohne Auslöser startest du die Aktion von Hand – auf dieser Seite oder im Dashboard-Widget.
        </p>
      )}

      <div className="dc-cmd-triggers__add">
        <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => onChange([...triggers, newTrigger("gameStart")])} disabled={triggers.length >= MAX_TRIGGERS}>
          Beim Spielstart
        </Button>
        <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => onChange([...triggers, newTrigger("gameEnd")])} disabled={triggers.length >= MAX_TRIGGERS}>
          Beim Spielende
        </Button>
      </div>
    </div>
  );
}
