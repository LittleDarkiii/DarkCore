// Widget-Register: Jedes Dashboard-Widget wird hier einmal angemeldet.
// Das Layout (welche Widgets, Reihenfolge, Breite) wird separat gespeichert – siehe layout.ts.
// Phase 7 (Customization Studio) nutzt dieses Register zum Verschieben/Ein-/Ausblenden/Größe ändern.
import type { ComponentType, ReactNode } from "react";
import { Clock, Cpu, Gamepad2, Star, Zap } from "lucide-react";
import { FavoritesWidget } from "./FavoritesWidget";
import { PlaytimeWidget } from "./PlaytimeWidget";
import { QuickAccessWidget } from "./QuickAccessWidget";
import { RecentGamesWidget } from "./RecentGamesWidget";
import { SystemWidget } from "./SystemWidget";

/** Breite im 12-Spalten-Raster. */
export type WidgetSpan = 3 | 4 | 6 | 8 | 12;

export interface WidgetDefinition {
  id: string;
  title: string;
  icon: ReactNode;
  defaultSpan: WidgetSpan;
  allowedSpans: WidgetSpan[];
  component: ComponentType;
}

export const WIDGETS: WidgetDefinition[] = [
  {
    id: "playtime",
    title: "Gesamtspielzeit",
    icon: <Clock />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    component: PlaytimeWidget,
  },
  {
    id: "system",
    title: "PC-Auslastung",
    icon: <Cpu />,
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
    component: SystemWidget,
  },
  {
    id: "quick-access",
    title: "Schnellzugriff",
    icon: <Zap />,
    defaultSpan: 6,
    allowedSpans: [6, 8, 12],
    component: QuickAccessWidget,
  },
  {
    id: "recent-games",
    title: "Zuletzt gespielt",
    icon: <Gamepad2 />,
    defaultSpan: 8,
    allowedSpans: [6, 8, 12],
    component: RecentGamesWidget,
  },
  {
    id: "favorites",
    title: "Lieblingsspiele",
    icon: <Star />,
    defaultSpan: 4,
    allowedSpans: [4, 6, 8, 12],
    component: FavoritesWidget,
  },
];

export const widgetById = new Map(WIDGETS.map((w) => [w.id, w]));
