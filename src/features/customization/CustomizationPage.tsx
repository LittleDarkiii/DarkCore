// Customization Studio – DARKCORE nach eigenem Geschmack gestalten.
import { useEffect, useState } from "react";
import { ArrowLeftRight, Check, Layers, Palette, PanelLeft, Save, Sparkles, Trash2, User } from "lucide-react";
import { ALWAYS_VISIBLE, availableNavItems, HIDDEN_SETTING, parseHidden } from "../../app/navigation";
import { Button, Card, Field, PageHeader, Toggle } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useSetting, useSettings } from "../../lib/store/settings";
import { toast } from "../../lib/store/toasts";
import {
  ACCENTS,
  activeGradient,
  contrast,
  GRADIENT_ON_SETTING,
  GRADIENT_SETTING,
  gradientCss,
  GRADIENTS,
  isHex,
  mix,
  onGradient,
  THEMES,
  worstContrast,
} from "../../lib/theme";
import type { SavedLayout } from "../../lib/types";
import { parseLayout, serializeLayout } from "../dashboard/layout";
import { useDashboardLayout, WidgetManager } from "./WidgetManager";
import { FontCard } from "./FontCard";
import { DashboardLookCard } from "./DashboardLookCard";
import { useSeason } from "../season/useSeason";
import "./customization.css";
import { t, tj } from "../../lib/i18n";

export function CustomizationPage() {
  return (
    <>
      <PageHeader eyebrow={t("Anpassen")} title={t("Customization Studio")} description={t("Gestalte DARKCORE nach deinem Geschmack – alles wird sofort übernommen und gespeichert.")} />
      <div className="dc-studio">
        <WidgetManager />
        <DashboardLookCard />
        <LayoutsCard />
        <AccentCard />
        <ThemeCard />
        <FontCard />
        <SidebarCard />
        <PersonalCard />
      </div>
    </>
  );
}

// ── Gespeicherte Layouts ─────────────────────────────────────

function LayoutsCard() {
  const { layout, save } = useDashboardLayout();
  const [layouts, setLayouts] = useState<SavedLayout[]>([]);
  const [name, setName] = useState("");

  useEffect(() => {
    if (isTauri()) api.listLayouts().then(setLayouts).catch(() => undefined);
  }, []);

  async function saveCurrent() {
    try {
      setLayouts(await api.saveLayout(name, serializeLayout(layout)));
      toast.success(t("Layout „{trim}“ gespeichert", { trim: name.trim() }));
      setName("");
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function remove(l: SavedLayout) {
    try {
      setLayouts(await api.deleteLayout(l.id));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const current = serializeLayout(layout);

  return (
    <Card title={t("Layouts")} icon={<Layers />}>
      <p className="dc-studio__hint">{t("Speichere verschiedene Dashboard-Anordnungen, z. B. „Gaming“ und „Aufnahme“, und wechsle mit einem Klick.")}</p>
      <div className="dc-field__row">
        <input
          className="dc-input"
          placeholder={t("Name für das aktuelle Layout")}
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && void saveCurrent()}
        />
        <Button icon={<Save />} disabled={!name.trim() || !isTauri()} onClick={() => void saveCurrent()}>
          {t("Speichern")}</Button>
      </div>
      {layouts.length > 0 && (
        <ul className="dc-layouts">
          {layouts.map((l) => {
            const active = serializeLayout(parseLayout(l.layout)) === current;
            return (
              <li key={l.id} className={active ? "is-active" : undefined}>
                <span>
                  {active && <Check />}
                  {l.name}
                </span>
                <Button size="sm" variant="secondary" disabled={active} onClick={() => save(parseLayout(l.layout))}>
                  {active ? t("Aktiv") : t("Anwenden")}
                </Button>
                <button className="dc-iconbtn" title={t("Löschen")} onClick={() => void remove(l)}>
                  <Trash2 />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ── Akzentfarbe ──────────────────────────────────────────────

function AccentCard() {
  const isGradient = useSetting(GRADIENT_ON_SETTING, "0") === "1";
  const set = useSettings((s) => s.set);
  const season = useSeason();

  return (
    <Card title={t("Akzentfarbe")} icon={<Palette />}>
      <div className="dc-segmented dc-accentmode" role="radiogroup" aria-label={t("Art der Akzentfarbe")}>
        {[false, true].map((g) => (
          <button key={String(g)} role="radio" aria-checked={isGradient === g} className={isGradient === g ? "is-active" : undefined} onClick={() => void set(GRADIENT_ON_SETTING, g ? "1" : "0")}>
            {g ? t("Farbverlauf") : t("Einfarbig")}
          </button>
        ))}
      </div>
      {isGradient ? <GradientPicker /> : <SolidPicker />}
      {season && <p className="dc-studio__warn">{t("Gerade läuft ein Saison-Modus mit eigenen Farben. Deine Auswahl wird gespeichert und gilt wieder, sobald er endet.")}</p>}
      <p className="dc-studio__hint">
        {t("Diagramme mit mehreren Linien behalten ihre geprüften Farben, damit sie immer gut unterscheidbar bleiben.")}</p>
    </Card>
  );
}

function SolidPicker() {
  const accent = useSetting("ui.accent", "#E04444");
  const set = useSettings((s) => s.set);
  const lowContrast = isHex(accent) && contrast(accent, "#181818") < 3;
  return (
    <>
      <div className="dc-swatches">
        {ACCENTS.map((a) => (
          <button
            key={a.id}
            className={accent.toLowerCase() === a.hex.toLowerCase() ? "dc-swatch is-active" : "dc-swatch"}
            style={{ background: a.hex }}
            title={a.name}
            aria-label={a.name}
            onClick={() => void set("ui.accent", a.hex)}
          >
            {accent.toLowerCase() === a.hex.toLowerCase() && <Check />}
          </button>
        ))}
      </div>
      <label className="dc-colorpick">
        <input type="color" value={isHex(accent) ? accent : "#e04444"} onChange={(e) => void set("ui.accent", e.target.value)} />
        <span>
          {tj("Eigene Farbe <b>{toUpperCase}</b>", { toUpperCase: accent.toUpperCase() })}
        </span>
      </label>
      {lowContrast && <p className="dc-studio__warn">{t("Diese Farbe ist sehr dunkel und auf dem Hintergrund schwer zu erkennen.")}</p>}
    </>
  );
}

function GradientPicker() {
  const stops = activeGradient("1", useSetting(GRADIENT_SETTING, ""))!;
  const set = useSettings((s) => s.set);
  const save = (next: string[]) => void set(GRADIENT_SETTING, next.join(","));
  const current = stops.join(",").toLowerCase();
  const hardToRead = worstContrast(stops, "#181818") < 3 || worstContrast(stops, onGradient(stops)) < 3;

  return (
    <>
      <div className="dc-gradients">
        {GRADIENTS.map((g) => {
          const active = g.stops.join(",").toLowerCase() === current;
          return (
            <button key={g.id} className={active ? "dc-gradient is-active" : "dc-gradient"} aria-pressed={active} onClick={() => save(g.stops)}>
              <span style={{ background: gradientCss(g.stops) }}>{active && <Check />}</span>
              {g.name}
            </button>
          );
        })}
      </div>
      <div className="dc-gradientpick">
        <span className="dc-gradientpick__label">{t("Eigener Verlauf")}</span>
        <div className="dc-gradientpick__row">
          {stops.map((color, i) => (
            <input key={i} type="color" value={color.toLowerCase()} aria-label={t("Farbe {n}", { n: i + 1 })} title={t("Farbe {n}", { n: i + 1 })} onChange={(e) => save(stops.map((s, j) => (j === i ? e.target.value : s)))} />
          ))}
          <Button size="sm" variant="secondary" icon={<ArrowLeftRight />} onClick={() => save([...stops].reverse())}>
            {t("Umdrehen")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => save(stops.length === 3 ? [stops[0]!, stops[2]!] : [stops[0]!, mix(stops[0]!, stops[1]!), stops[1]!])}>
            {stops.length === 3 ? t("Nur zwei Farben") : t("Dritte Farbe")}
          </Button>
        </div>
        <b className="dc-gradientpick__sample" style={{ backgroundImage: gradientCss(stops) }}>
          DARKCORE
        </b>
      </div>
      {hardToRead && <p className="dc-studio__warn">{t("Mindestens eine Farbe ist sehr dunkel. Überschriften oder Knöpfe sind damit teilweise schwer zu lesen.")}</p>}
      <p className="dc-studio__hint">{t("Der Verlauf färbt Überschriften, Logo, Knöpfe, Schalter und Balken, auch im Mini-Modus. Kleine Texte und Symbole behalten zur Lesbarkeit eine feste Farbe daraus.")}</p>
    </>
  );
}

// ── Design ───────────────────────────────────────────────────

function ThemeCard() {
  const theme = useSetting("ui.theme", "darkcore");
  const set = useSettings((s) => s.set);
  return (
    <Card title={t("Design")} icon={<Sparkles />}>
      <div className="dc-themes">
        {THEMES.map((item) => (
          <button
            key={item.id}
            className={theme === item.id ? "dc-theme is-active" : "dc-theme"}
            onClick={() => void set("ui.theme", item.id)}
          >
            <span className="dc-theme__preview" style={{ background: item.vars["--dc-bg-primary"] }}>
              <i style={{ background: item.vars["--dc-bg-secondary"], borderColor: item.vars["--dc-border"] }} />
              <i style={{ background: item.vars["--dc-bg-card"], borderColor: item.vars["--dc-border"] }} />
              <em />
            </span>
            <b>{item.name}</b>
            <span>{item.description}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

// ── Sidebar ──────────────────────────────────────────────────

function SidebarCard() {
  const hidden = parseHidden(useSetting(HIDDEN_SETTING, "[]"));
  const collapsed = useSetting("ui.sidebar.collapsed", "0") === "1";
  const set = useSettings((s) => s.set);
  const values = useSettings((s) => s.values);

  const toggle = (id: string) =>
    void set(HIDDEN_SETTING, JSON.stringify(hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id]));

  return (
    <Card title={t("Sidebar")} icon={<PanelLeft />}>
      <Toggle checked={collapsed} onChange={(v) => void set("ui.sidebar.collapsed", v ? "1" : "0")} label={t("Kompakt (nur Symbole)")} />
      <p className="dc-studio__hint">{t("Blende Bereiche aus, die du nicht brauchst. Dashboard, Customization und Einstellungen bleiben immer sichtbar.")}</p>
      <ul className="dc-navtoggles">
        {availableNavItems(values).filter((n) => !ALWAYS_VISIBLE.includes(n.id)).map((n) => (
          <li key={n.id}>
            <n.icon />
            <span>{n.label}</span>
            <Toggle checked={!hidden.includes(n.id)} onChange={() => toggle(n.id)} label={t("{label} anzeigen", { label: n.label })} hideLabel />
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Persönlich ───────────────────────────────────────────────

function PersonalCard() {
  const savedName = useSetting("user.name");
  const motion = useSetting("ui.motion", "1") !== "0";
  const set = useSettings((s) => s.set);
  const [name, setName] = useState(savedName);

  useEffect(() => setName(savedName), [savedName]);

  return (
    <Card title={t("Persönlich")} icon={<User />}>
      <Field label={t("Spielername")} hint={t("Für die Begrüßung auf dem Dashboard.")}>
        <div className="dc-field__row">
          <input
            className="dc-input"
            value={name}
            maxLength={32}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void set("user.name", name.trim())}
          />
          <Button disabled={name.trim() === savedName} onClick={() => void set("user.name", name.trim())}>
            {t("Speichern")}</Button>
        </div>
      </Field>
      <Toggle checked={motion} onChange={(v) => void set("ui.motion", v ? "1" : "0")} label={t("Animationen und Übergänge")} />
      <p className="dc-studio__hint">{t("Ohne Animationen wirkt DARKCORE ruhiger und spart minimal Leistung.")}</p>
    </Card>
  );
}
