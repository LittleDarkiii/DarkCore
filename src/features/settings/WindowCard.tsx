// Hintergrund & Mini-Modus: Verhalten beim Schließen, Inhalt und Aussehen des Mini-Fensters.
import { useEffect } from "react";
import { ArrowDown, ArrowUp, Award, Brush, PanelTopOpen, PictureInPicture2, Play, Workflow } from "lucide-react";
import { Button, Card, Toggle } from "../../components/ui";
import { isTauri } from "../../lib/api";
import { t } from "../../lib/i18n";
import { isModuleEnabled } from "../../lib/modules";
import { useCommand } from "../../lib/store/command";
import { useGames } from "../../lib/store/games";
import { useMini } from "../../lib/store/mini";
import { useSetting, useSettings } from "../../lib/store/settings";
import { MAX_PINS, parsePins, PIN_SETTING } from "../achievements/achievements";
import {
  MAX_MINI_ACTIONS,
  MAX_MINI_GAMES,
  MINI_GROUP_LABEL,
  MINI_ITEMS,
  MINI_ITEMS_SETTING,
  MINI_KEYS,
  MINI_OPACITIES,
  moveMiniItem,
  parseIdList,
  parseMiniItems,
  parseMiniLook,
  parseMiniShowcase,
  toggleMiniItem,
  type MiniGroup,
  type MiniItemId,
} from "../mini/items";

export const CLOSE_TO_TRAY_SETTING = "app.closeToTray";

export function WindowCard({ className }: { className?: string }) {
  const set = useSettings((s) => s.set);
  const values = useSettings((s) => s.values);
  const closeToTray = useSetting(CLOSE_TO_TRAY_SETTING, "1") !== "0";
  const items = parseMiniItems(values[MINI_ITEMS_SETTING]);
  const look = parseMiniLook(values);
  const mini = useMini();

  useEffect(() => {
    void useMini.getState().init();
  }, []);

  const save = (next: MiniItemId[]) => void set(MINI_ITEMS_SETTING, JSON.stringify(next));
  // Bausteine ausgeschalteter Module nur zeigen, wenn sie noch gewählt sind (damit man sie entfernen kann)
  const available = MINI_ITEMS.filter((i) => !i.module || isModuleEnabled(values, i.module) || items.includes(i.id));

  return (
    <Card title={t("Hintergrund & Mini-Modus")} icon={<PictureInPicture2 />} className={className}>
      <div className="dc-togglelist">
        <Toggle
          checked={closeToTray}
          onChange={(v) => void set(CLOSE_TO_TRAY_SETTING, v ? "1" : "0")}
          label={t("Beim Schließen im Hintergrund weiterlaufen")}
        />
      </div>
      <p className="dc-text-secondary dc-settings__note">
        {closeToTray
          ? t("Das ✕ blendet DARKCORE nur aus: Spielzeit und Leistungsverlauf werden weiter erfasst, die Oberfläche schläft. Öffnen und Beenden über das Symbol im Infobereich der Taskleiste.")
          : t("Das ✕ beendet DARKCORE komplett. Solange DARKCORE geschlossen ist, wird nichts erfasst.")}
      </p>

      <div className="dc-settings__sub">
        <PanelTopOpen /> {t("Mini-Modus: Inhalt")}</div>
      <p className="dc-text-secondary dc-settings__note">
        {t("Ein kleines Fenster, das immer im Vordergrund bleibt – auch über Spielen im randlosen Fenstermodus. Wähle aus, was es zeigt, und lege die Reihenfolge fest.")}
      </p>

      {items.length > 0 && (
        <div className="dc-minisel">
          <span className="dc-minisel__title">{t("Reihenfolge im Fenster")}</span>
          <ol className="dc-minisel__order">
            {items.map((id, index) => {
              const label = MINI_ITEMS.find((i) => i.id === id)!.label;
              return (
                <li key={id}>
                  <span>{label}</span>
                  <button
                    className="dc-iconbtn"
                    title={t("Nach oben")}
                    aria-label={t("{label} nach oben", { label })}
                    disabled={index === 0}
                    onClick={() => save(moveMiniItem(items, id, -1))}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    className="dc-iconbtn"
                    title={t("Nach unten")}
                    aria-label={t("{label} nach unten", { label })}
                    disabled={index === items.length - 1}
                    onClick={() => save(moveMiniItem(items, id, 1))}
                  >
                    <ArrowDown />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="dc-minigroups">
        {(Object.keys(MINI_GROUP_LABEL) as MiniGroup[]).map((g) => (
          <div key={g} className="dc-minigroup">
            <span className="dc-minisel__title">{MINI_GROUP_LABEL[g]}</span>
            {available
              .filter((i) => i.group === g)
              .map((i) => (
                <Toggle key={i.id} checked={items.includes(i.id)} onChange={() => save(toggleMiniItem(items, i.id))} label={i.label} />
              ))}
          </div>
        ))}
      </div>

      {items.includes("showcase") && (
        <div className="dc-minipick">
          <span className="dc-minisel__title">
            <Award /> {t("Erfolgs-Vitrine")}
          </span>
          <Choice
            label={t("Zeigt")}
            value={parseMiniShowcase(values[MINI_KEYS.showcase])}
            options={[
              ["pins", t("Favoriten-Erfolge")],
              ["rank", t("Aktueller Rang")],
            ]}
            onChange={(v) => void set(MINI_KEYS.showcase, v)}
          />
          {parseMiniShowcase(values[MINI_KEYS.showcase]) === "pins" && (
            <p className="dc-text-secondary dc-settings__note">
              {t("{n} von höchstens {max} angepinnt. Anpinnen kannst du auf der Seite „Erfolge“.", { n: parsePins(values[PIN_SETTING]).length, max: MAX_PINS })}
            </p>
          )}
        </div>
      )}
      {items.includes("launch") && <LaunchPicker />}
      {items.includes("command") && isModuleEnabled(values, "command") && <CommandPicker />}

      <div className="dc-settings__sub">
        <Brush /> {t("Mini-Modus: Aussehen")}</div>
      <div className="dc-minilook">
        <Choice
          label={t("Größe")}
          value={look.size}
          options={[
            ["s", t("Kompakt")],
            ["m", t("Normal")],
            ["l", t("Groß")],
          ]}
          onChange={(v) => void set(MINI_KEYS.size, v)}
        />
        <Choice
          label={t("Breite")}
          value={look.width}
          options={[
            ["narrow", t("Schmal")],
            ["normal", t("Normal")],
            ["wide", t("Breit")],
          ]}
          onChange={(v) => void set(MINI_KEYS.width, v)}
        />
        <Choice
          label={t("Deckkraft")}
          value={String(look.opacity)}
          options={MINI_OPACITIES.map((o) => [String(o), `${o} %`] as [string, string])}
          onChange={(v) => void set(MINI_KEYS.opacity, v)}
        />
      </div>
      <div className="dc-togglelist">
        <Toggle checked={look.header} onChange={(v) => void set(MINI_KEYS.header, v ? "1" : "0")} label={t("Kopfleiste anzeigen")} />
        <Toggle checked={look.locked} onChange={(v) => void set(MINI_KEYS.locked, v ? "1" : "0")} label={t("Position sperren")} />
      </div>
      {!look.header && (
        <p className="dc-text-secondary dc-settings__note">
          {t("Ohne Kopfleiste schließt du den Mini-Modus über das Symbol im Infobereich, die Titelleiste von DARKCORE oder Strg+K. Verschieben geht über den schmalen Streifen oben.")}
        </p>
      )}

      <div>
        <Button size="sm" variant={mini.open ? "secondary" : "primary"} icon={<PictureInPicture2 />} disabled={!isTauri()} onClick={() => void mini.toggle()}>
          {mini.open ? t("Mini-Modus schließen") : t("Mini-Modus öffnen")}
        </Button>
      </div>
    </Card>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}) {
  return (
    <div className="dc-minilook__row">
      <span>{label}</span>
      <div className="dc-segmented" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} role="radio" aria-checked={value === v} className={value === v ? "is-active" : undefined} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Auswahl einer begrenzten Anzahl von Einträgen (Spiele oder Aktionen) als Liste mit Haken. */
function IdPicker({
  title,
  icon,
  hint,
  settingKey,
  max,
  options,
}: {
  title: string;
  icon: React.ReactNode;
  hint: string;
  settingKey: string;
  max: number;
  options: { id: number; label: string }[];
}) {
  const raw = useSetting(settingKey, "");
  const set = useSettings((s) => s.set);
  const chosen = parseIdList(raw, max);
  const toggle = (id: number) => {
    const current = chosen ?? [];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(0, max);
    void set(settingKey, JSON.stringify(next));
  };
  return (
    <div className="dc-minipick">
      <span className="dc-minisel__title">
        {icon} {title}
      </span>
      <p className="dc-text-secondary dc-settings__note">{chosen ? t("{n} von höchstens {max} gewählt", { n: chosen.length, max }) : hint}</p>
      <div className="dc-minipick__list">
        {options.length === 0 && <span className="dc-text-secondary">{t("Nichts vorhanden")}</span>}
        {options.map((o) => {
          const on = chosen?.includes(o.id) ?? false;
          return (
            <button
              key={o.id}
              className={on ? "dc-catchip is-on" : "dc-catchip"}
              aria-pressed={on}
              disabled={!on && (chosen?.length ?? 0) >= max}
              onClick={() => toggle(o.id)}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LaunchPicker() {
  const games = useGames((s) => s.games);
  return (
    <IdPicker
      title={t("Schnellstart: Spiele")}
      icon={<Play />}
      hint={t("Ohne Auswahl zeigt der Mini-Modus deine ersten Lieblingsspiele.")}
      settingKey={MINI_KEYS.launchGames}
      max={MAX_MINI_GAMES}
      options={games.map((g) => ({ id: g.id, label: g.name }))}
    />
  );
}

function CommandPicker() {
  const actions = useCommand((s) => s.actions);
  useEffect(() => {
    if (!useCommand.getState().loaded) void useCommand.getState().load();
  }, []);
  return (
    <IdPicker
      title={t("COMMAND: Aktionen")}
      icon={<Workflow />}
      hint={t("Ohne Auswahl zeigt der Mini-Modus deine ersten drei Aktionen.")}
      settingKey={MINI_KEYS.commandActions}
      max={MAX_MINI_ACTIONS}
      options={actions.filter((a) => a.enabled).map((a) => ({ id: a.id, label: a.name }))}
    />
  );
}
