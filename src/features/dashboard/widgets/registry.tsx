// Widget-Register: Jedes Dashboard-Widget wird hier einmal angemeldet.
// Das Layout (welche Widgets, Reihenfolge, Breite) wird separat gespeichert – siehe layout.ts.
// Das Customization Studio nutzt dieses Register zum Verschieben, Ein-/Ausblenden und für die Größe.
import type { ComponentType, ReactNode } from "react";
import { Clock, Cpu, FolderKanban, Gamepad2, NotebookPen, Star, Timer, Zap, Link2, Workflow } from "lucide-react";
import { ProjectsWidget } from "./ProjectsWidget";
import { isModuleEnabled } from "../../../lib/modules";
import type { ModuleId, Settings } from "../../../lib/types";
import { CommandWidget } from "./CommandWidget";
import { FavoritesWidget } from "./FavoritesWidget";
import { NotesWidget } from "./NotesWidget";
import { PlaytimeWidget } from "./PlaytimeWidget";
import { QuickAccessWidget } from "./QuickAccessWidget";
import { RecentGamesWidget } from "./RecentGamesWidget";
import { ShortcutsWidget } from "./ShortcutsWidget";
import { SystemWidget } from "./SystemWidget";
import { TimerWidget } from "./TimerWidget";

/** Breite im 12-Spalten-Raster. */
export type WidgetSpan = 3 | 4 | 6 | 8 | 12;

export interface WidgetDefinition {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  defaultSpan: WidgetSpan;
  allowedSpans: WidgetSpan[];
  /** Neu hinzugekommene Widgets sind standardmäßig ausgeblendet, damit sich das Dashboard nicht ungefragt ändert. */
  defaultEnabled?: boolean;
  component: ComponentType;
  /** Gehört zu einem zuschaltbaren Modul → nur verfügbar, wenn das Modul eingeschaltet ist. */
  module?: ModuleId;
}

export const SPAN_LABEL: Record<WidgetSpan, string> = { 3: "S", 4: "M", 6: "L", 8: "XL", 12: "Voll" };

export const WIDGETS: WidgetDefinition[] = [
  {
    id: "playtime",
    title: "Gesamtspielzeit",
    description: "Spielzeit gesamt, diese Woche und die letzten 7 Tage",
    icon: <Clock />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    component: PlaytimeWidget,
  },
  {
    id: "system",
    title: "PC-Auslastung",
    description: "Live-Auslastung von CPU, GPU und RAM",
    icon: <Cpu />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    component: SystemWidget,
  },
  {
    id: "quick-access",
    title: "Schnellzugriff",
    description: "Direkt zu den wichtigsten Bereichen von DARKCORE",
    icon: <Zap />,
    defaultSpan: 6,
    allowedSpans: [6, 8, 12],
    component: QuickAccessWidget,
  },
  {
    id: "recent-games",
    title: "Zuletzt gespielt",
    description: "Deine zuletzt gestarteten Spiele mit Schnellstart",
    icon: <Gamepad2 />,
    defaultSpan: 8,
    allowedSpans: [6, 8, 12],
    component: RecentGamesWidget,
  },
  {
    id: "favorites",
    title: "Lieblingsspiele",
    description: "Als Favorit markierte Spiele",
    icon: <Star />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8, 12],
    component: FavoritesWidget,
  },
  {
    id: "shortcuts",
    title: "Eigene Schnellzugriffe",
    description: "Ordner, Programme und Links aus den Quick Tools",
    icon: <Link2 />,
    defaultSpan: 6,
    allowedSpans: [4, 6, 8, 12],
    defaultEnabled: false,
    component: ShortcutsWidget,
  },
  {
    id: "timer",
    title: "Gaming-Timer",
    description: "Laufende Timer und Schnellstart",
    icon: <Timer />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    defaultEnabled: false,
    component: TimerWidget,
  },
  {
    id: "notes",
    title: "Notizen",
    description: "Angeheftete Notizen aus dem Notizblock",
    icon: <NotebookPen />,
    defaultSpan: 4,
    allowedSpans: [3, 4, 6, 8],
    defaultEnabled: false,
    component: NotesWidget,
  },
  {
    id: "projects",
    title: "Aktive Projekte",
    description: "Laufende Projekte mit Fortschritt und nächster Fälligkeit",
    icon: <FolderKanban />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8, 12],
    defaultEnabled: false,
    component: ProjectsWidget,
  },
  {
    id: "command",
    title: "COMMAND",
    description: "Deine Aktionen mit einem Klick starten",
    icon: <Workflow />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8, 12],
    defaultEnabled: false,
    component: CommandWidget,
    module: "command",
  },
];

/** Gibt es das Widget gerade? (Widgets ausgeschalteter Module bleiben im Layout gespeichert, aber unsichtbar.) */
export const isWidgetAvailable = (id: string, values: Settings): boolean => {
  const def = widgetById.get(id);
  return !!def && (!def.module || isModuleEnabled(values, def.module));
};

export const widgetById = new Map(WIDGETS.map((w) => [w.id, w]));
