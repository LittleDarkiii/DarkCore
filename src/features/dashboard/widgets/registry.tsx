// Widget-Register: Jedes Dashboard-Widget wird hier einmal angemeldet.
// Das Layout (welche Widgets, Reihenfolge, Breite) wird separat gespeichert – siehe layout.ts.
// Das Customization Studio nutzt dieses Register zum Verschieben, Ein-/Ausblenden und für die Größe.
import type { ComponentType, ReactNode } from "react";
import { Award, Clock, Cpu, ThumbsUp, Target, Dices, FolderKanban, Gamepad2, HardDrive, NotebookPen, Radar, Star, Timer, Trophy, Zap, Link2, Workflow, TreePine } from "lucide-react";
import { RandomGameWidget } from "./RandomGameWidget";
import { StorageWidget } from "./StorageWidget";
import { TopGamesWidget } from "./TopGamesWidget";
import { WatchdogWidget } from "./WatchdogWidget";
import { NowPlayingWidget } from "./NowPlayingWidget";
import { Headphones } from "lucide-react";
import { ProjectsWidget } from "./ProjectsWidget";
import { isModuleEnabled } from "../../../lib/modules";
import type { ModuleId, Settings } from "../../../lib/types";
import { CommandWidget } from "./CommandWidget";
import { FavoritesWidget } from "./FavoritesWidget";
import { NotesWidget } from "./NotesWidget";
import { PlaytimeWidget } from "./PlaytimeWidget";
import { AchievementsWidget } from "./AchievementsWidget";
import { PartnerWidget } from "../../games/PartnerCard";
import { partnersForLibrary } from "../../games/partners";
import type { Game } from "../../../lib/types";
import type { SeasonId } from "../../season/seasons";
import { GoalsWidget } from "./GoalsWidget";
import { QuickAccessWidget } from "./QuickAccessWidget";
import { RecentGamesWidget } from "./RecentGamesWidget";
import { ShortcutsWidget } from "./ShortcutsWidget";
import { SystemWidget } from "./SystemWidget";
import { TimerWidget } from "./TimerWidget";
import { t } from "../../../lib/i18n";

/** Breite im 12-Spalten-Raster. */
export type WidgetSpan = 3 | 4 | 6 | 8 | 12;

/** Einstellung eines Widgets: Auswahl (`choices`) oder Schalter (`toggle`, Werte "1"/"0"). */
export interface WidgetOption {
  key: string;
  label: string;
  default: string;
  choices?: { value: string; label: string }[];
  toggle?: boolean;
}

/** Werte der Widget-Einstellungen (immer vollständig, Standardwerte ergänzt). */
export type WidgetOptions = Record<string, string>;
export interface WidgetProps {
  options: WidgetOptions;
}

/** Gespeicherte Werte prüfen und mit Standardwerten ergänzen. */
export function resolveOptions(def: Pick<WidgetDefinition, "options">, saved: Record<string, unknown> | undefined): WidgetOptions {
  const out: WidgetOptions = {};
  for (const o of def.options ?? []) {
    const v = saved?.[o.key];
    const valid = typeof v === "string" && (o.toggle ? v === "1" || v === "0" : !o.choices || o.choices.some((c) => c.value === v));
    out[o.key] = valid ? v : o.default;
  }
  return out;
}

const count = (key: string, label: string, values: number[], def: number): WidgetOption => ({
  key,
  label,
  default: String(def),
  choices: values.map((v) => ({ value: String(v), label: String(v) })),
});
const toggle = (key: string, label: string, def = true): WidgetOption => ({ key, label, default: def ? "1" : "0", toggle: true });

export interface WidgetDefinition {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  /** Anderer Titel und Symbol, solange ein Special läuft (Aussehen in season.css über data-festive) */
  festive?: Partial<Record<SeasonId, { title: string; icon: ReactNode }>>;
  defaultSpan: WidgetSpan;
  allowedSpans: WidgetSpan[];
  /** Neu hinzugekommene Widgets sind standardmäßig ausgeblendet, damit sich das Dashboard nicht ungefragt ändert. */
  defaultEnabled?: boolean;
  component: ComponentType<WidgetProps>;
  /** Einstellungen im Customization Studio (Zahnrad) */
  options?: WidgetOption[];
  /** Gehört zu einem zuschaltbaren Modul → nur verfügbar, wenn das Modul eingeschaltet ist. */
  module?: ModuleId;
  /** Nur zeigen, wenn es etwas zu zeigen gibt (z. B. Empfehlung mit passendem Spiel) */
  visible?: (values: Settings, games: Game[]) => boolean;
}

export const SPAN_LABEL: Record<WidgetSpan, string> = { 3: "S", 4: "M", 6: "L", 8: "XL", 12: t("Voll") };

export const WIDGETS: WidgetDefinition[] = [
  {
    id: "playtime",
    title: t("Gesamtspielzeit"),
    description: t("Spielzeit gesamt, diese Woche und die letzten 7 Tage"),
    icon: <Clock />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    component: PlaytimeWidget,
    options: [
      toggle("chart", "Diagramm anzeigen"),
      { key: "days", label: t("Tage im Diagramm"), default: "7", choices: [{ value: "7", label: "7" }, { value: "14", label: "14" }] },
    ],
  },
  {
    id: "goals",
    title: t("Ziele & Serien"),
    description: t("Wochen-/Tagesziel für die Spielzeit und Tage am Stück"),
    icon: <Target />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6],
    defaultEnabled: false,
    component: GoalsWidget,
  },
  {
    id: "achievements",
    title: t("Erfolge"),
    description: t("Deine Lieblings-Erfolge und der Gesamtfortschritt"),
    icon: <Award />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8],
    defaultEnabled: false,
    component: AchievementsWidget,
  },
  {
    id: "partners",
    title: t("Empfehlung"),
    description: t("Empfehlungen, die zu deinen Spielen passen (z. B. RadTrack bei VALORANT)"),
    icon: <ThumbsUp />,
    defaultSpan: 6,
    allowedSpans: [4, 6, 8, 12],
    component: PartnerWidget,
    visible: (values, games) => partnersForLibrary(games, values).length > 0,
  },
  {
    id: "system",
    title: t("PC-Auslastung"),
    description: t("Live-Auslastung von CPU, GPU und RAM"),
    icon: <Cpu />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    component: SystemWidget,
    options: [toggle("gpu", "Grafikkarte anzeigen"), toggle("ram", "Arbeitsspeicher anzeigen"), toggle("temps", "Temperaturen anzeigen")],
  },
  {
    id: "quick-access",
    title: t("Schnellzugriff"),
    description: t("Direkt zu den wichtigsten Bereichen von DARKCORE"),
    icon: <Zap />,
    defaultSpan: 6,
    allowedSpans: [6, 8, 12],
    component: QuickAccessWidget,
  },
  {
    id: "recent-games",
    title: t("Zuletzt gespielt"),
    description: t("Deine zuletzt gestarteten Spiele mit Schnellstart"),
    icon: <Gamepad2 />,
    defaultSpan: 8,
    allowedSpans: [6, 8, 12],
    component: RecentGamesWidget,
    options: [count("count", t("Anzahl Spiele"), [3, 4, 5, 6, 8], 5)],
  },
  {
    id: "favorites",
    title: t("Lieblingsspiele"),
    description: t("Als Favorit markierte Spiele"),
    icon: <Star />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8, 12],
    component: FavoritesWidget,
    options: [count("count", t("Anzahl Spiele"), [3, 6, 9, 12], 6)],
  },
  {
    id: "shortcuts",
    title: t("Eigene Schnellzugriffe"),
    description: t("Ordner, Programme und Links aus den Quick Tools"),
    icon: <Link2 />,
    defaultSpan: 6,
    allowedSpans: [4, 6, 8, 12],
    defaultEnabled: false,
    component: ShortcutsWidget,
  },
  {
    id: "timer",
    title: t("Gaming-Timer"),
    description: t("Laufende Timer und Schnellstart"),
    icon: <Timer />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    defaultEnabled: false,
    component: TimerWidget,
  },
  {
    id: "notes",
    title: t("Notizen"),
    description: t("Angeheftete Notizen aus dem Notizblock"),
    icon: <NotebookPen />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6, 8],
    defaultEnabled: false,
    component: NotesWidget,
  },
  {
    id: "projects",
    title: t("Aktive Projekte"),
    description: t("Laufende Projekte mit Fortschritt und nächster Fälligkeit"),
    icon: <FolderKanban />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8, 12],
    defaultEnabled: false,
    component: ProjectsWidget,
    options: [count("count", t("Anzahl Projekte"), [2, 4, 6], 4)],
  },
  {
    id: "command",
    title: "COMMAND",
    description: t("Deine Aktionen mit einem Klick starten"),
    icon: <Workflow />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8, 12],
    defaultEnabled: false,
    component: CommandWidget,
    module: "command",
  },
  {
    id: "random-game",
    title: t("Was spiele ich heute?"),
    festive: { christmas: { title: t("Was spiele ich an Weihnachten?"), icon: <TreePine /> } },
    description: t("Ein zufälliger Spielvorschlag aus deiner Bibliothek"),
    icon: <Dices />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6],
    defaultEnabled: false,
    component: RandomGameWidget,
    options: [
      {
        key: "pool",
        label: t("Vorschläge aus"),
        default: "all",
        choices: [
          { value: "all", label: t("Allen Spielen") },
          { value: "favorites", label: t("Favoriten") },
          { value: "forgotten", label: t("Lange nicht gespielt") },
        ],
      },
    ],
  },
  {
    id: "top-games",
    title: t("Meistgespielt"),
    description: t("Deine meistgespielten Spiele im gewählten Zeitraum"),
    icon: <Trophy />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6, 8],
    defaultEnabled: false,
    component: TopGamesWidget,
    options: [
      {
        key: "range",
        label: t("Zeitraum"),
        default: "week",
        choices: [
          { value: "week", label: t("Diese Woche") },
          { value: "month", label: t("Dieser Monat") },
          { value: "all", label: t("Insgesamt") },
        ],
      },
      count("count", t("Anzahl Spiele"), [3, 5, 8], 5),
    ],
  },
  {
    id: "storage",
    title: t("Speicherplatz"),
    description: t("Freier Platz auf deinen Laufwerken"),
    icon: <HardDrive />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6, 8],
    defaultEnabled: false,
    component: StorageWidget,
    options: [toggle("external", "Externe Laufwerke anzeigen", false)],
  },
  {
    id: "watchdog",
    title: t("Systemwächter"),
    description: t("Temperaturen und die letzte Warnung auf einen Blick"),
    icon: <Radar />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6],
    defaultEnabled: false,
    component: WatchdogWidget,
    module: "watchdog",
  },
  {
    id: "now-playing",
    title: t("Läuft gerade"),
    description: t("Aktueller Song und heutige Hörzeit"),
    icon: <Headphones />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6],
    defaultEnabled: false,
    component: NowPlayingWidget,
    module: "music",
  },
];

/** Gibt es das Widget gerade? (Widgets ausgeschalteter Module bleiben im Layout gespeichert, aber unsichtbar.) */
export const isWidgetAvailable = (id: string, values: Settings): boolean => {
  const def = widgetById.get(id);
  return !!def && (!def.module || isModuleEnabled(values, def.module));
};

export const widgetById = new Map(WIDGETS.map((w) => [w.id, w]));
