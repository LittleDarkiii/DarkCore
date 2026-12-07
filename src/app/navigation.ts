// Zentrale Liste aller Bereiche. Sidebar UND Router lesen hieraus –
// ein neuer Bereich muss also nur hier eingetragen werden.
import type { LucideIcon } from "lucide-react";
import { isModuleEnabled } from "../lib/modules";
import type { ModuleId, Settings as SettingValues } from "../lib/types";
import {
  BarChart3,
  Gamepad2,
  Gauge,
  Headphones,
  LayoutDashboard,
  Palette,
  Radar,
  Rocket,
  Settings,
  Activity,
  FolderKanban,
  Workflow,
  Wrench,
} from "lucide-react";

export interface NavItem {
  id: string;
  path: string;
  label: string;
  icon: LucideIcon;
  group: NavGroup;
  /** Phase, in der der Bereich fertig gebaut wird. */
  phase: number;
  /** Kurzbeschreibung + geplante Funktionen (für die „In Entwicklung“-Ansicht). */
  summary: string;
  planned: string[];
  /** Gehört zu einem zuschaltbaren Modul → nur sichtbar, wenn das Modul eingeschaltet ist. */
  module?: ModuleId;
}

export type NavGroup = "Übersicht" | "Bibliothek" | "System" | "Werkzeuge" | "Anpassen";

export const NAV_GROUPS: NavGroup[] = ["Übersicht", "Bibliothek", "System", "Werkzeuge", "Anpassen"];

export const NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    path: "/",
    label: "Dashboard",
    icon: LayoutDashboard,
    group: "Übersicht",
    phase: 2,
    summary: "Deine Kommandozentrale.",
    planned: [],
  },
  {
    id: "statistics",
    path: "/statistics",
    label: "Statistiken",
    icon: BarChart3,
    group: "Übersicht",
    phase: 5,
    summary: "Dein persönliches Statistikzentrum – alles lokal erfasst.",
    planned: [
      "Gesamtspielzeit und Spielzeit pro Spiel",
      "Tages-, Wochen- und Monatsauswertungen",
      "Gaming-Historie und meistgespielte Spiele",
      "Persönliche Rekorde",
      "Automatische Erfassung über laufende Prozesse oder manuelle Einträge",
    ],
  },
  {
    id: "games",
    path: "/games",
    label: "My Games",
    icon: Gamepad2,
    group: "Bibliothek",
    phase: 3,
    summary: "Deine komplette Spielebibliothek mit eigenen Profilseiten.",
    planned: [
      "Spiele hinzufügen, bearbeiten und löschen",
      "Cover, Beschreibung, Installationspfad und EXE",
      "Kategorien, Favoriten, Suche und Filter",
      "Spiele direkt aus DARKCORE starten",
      "Game Profiles mit Notizen und Statistiken",
    ],
  },
  {
    id: "launchers",
    path: "/launchers",
    label: "Launcher",
    icon: Rocket,
    group: "Bibliothek",
    phase: 6,
    summary: "Alle Gaming-Launcher an einem Ort.",
    planned: [
      "Steam, Riot Client, Epic Games, Ubisoft Connect, EA App",
      "Automatische Erkennung der Installationspfade",
      "Launcher direkt starten",
    ],
  },
  {
    id: "monitor",
    path: "/monitor",
    label: "PC Monitor",
    icon: Activity,
    group: "System",
    phase: 4,
    summary: "Echte Live-Werte deiner Hardware.",
    planned: [
      "CPU: Auslastung, Takt, Temperatur (falls verfügbar)",
      "GPU: Auslastung, Temperatur, VRAM, Takt (NVIDIA NVML)",
      "RAM: Gesamt, belegt, frei",
      "Datenträger und Netzwerk (Download/Upload)",
      "Live-Diagramme",
    ],
  },
  {
    id: "performance",
    path: "/performance",
    label: "Performance",
    icon: Gauge,
    group: "System",
    phase: 7,
    summary: "Hardware-Verläufe über Zeit.",
    planned: [
      "Auslastungsverläufe für CPU, GPU und RAM",
      "Temperatur- und Netzwerkdiagramme",
      "Vorbereitet für späteres FPS-Tracking",
    ],
  },
  {
    id: "music",
    path: "/music",
    label: "Musik",
    icon: Headphones,
    group: "Bibliothek",
    phase: 13,
    summary: "Spotify-Hörzeit, Lieblingssongs und Künstler.",
    planned: [],
    module: "music",
  },
  {
    id: "watchdog",
    path: "/watchdog",
    label: "Systemwächter",
    icon: Radar,
    group: "System",
    phase: 11,
    summary: "Warnungen bei Hitze, vollem Speicher und knappem Platz.",
    planned: [],
    module: "watchdog",
  },
  {
    id: "tools",
    path: "/tools",
    label: "Quick Tools",
    icon: Wrench,
    group: "Werkzeuge",
    phase: 6,
    summary: "Praktische Helfer für zwischendurch.",
    planned: [
      "Notizblock, Gaming-Timer, Taschenrechner",
      "Screenshot-Verwaltung",
      "Ordner-Schnellzugriffe und Discord-Verknüpfung",
      "Eigene Schnellzugriffe",
    ],
  },
  {
    id: "projects",
    path: "/projects",
    label: "Projekte",
    icon: FolderKanban,
    group: "Werkzeuge",
    phase: 12,
    summary: "Gaming-Projekte mit Aufgaben, Notizen, Ordnern und Links.",
    planned: [],
  },
  {
    id: "command",
    path: "/command",
    label: "COMMAND",
    icon: Workflow,
    group: "Werkzeuge",
    phase: 11,
    summary: "Eigene Aktionen und Automatisierungen.",
    planned: [],
    module: "command",
  },
  {
    id: "customization",
    path: "/customization",
    label: "Customization",
    icon: Palette,
    group: "Anpassen",
    phase: 7,
    summary: "Gestalte DARKCORE nach deinem Geschmack.",
    planned: [
      "Widgets verwalten, verschieben, in der Größe ändern",
      "Dashboard-Layouts speichern",
      "Akzentfarben und Designs",
      "Sidebar anpassen",
    ],
  },
  {
    id: "settings",
    path: "/settings",
    label: "Einstellungen",
    icon: Settings,
    group: "Anpassen",
    phase: 8,
    summary: "Allgemeine Einstellungen und App-Informationen.",
    planned: [
      "Autostart und Benachrichtigungen",
      "Sprache und Themes",
      "Datensicherung und Wiederherstellung",
      "Updates",
    ],
  },
];

/** Diese Bereiche lassen sich nicht ausblenden (sonst käme man nicht mehr an die Einstellungen). */
export const ALWAYS_VISIBLE = ["dashboard", "customization", "settings"];
export const HIDDEN_SETTING = "ui.sidebar.hidden";

/** Liest die ausgeblendeten Bereiche aus der Einstellung (JSON-Liste von IDs). */
export function parseHidden(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !ALWAYS_VISIBLE.includes(x)) : [];
  } catch {
    return [];
  }
}

/** Bereiche, die es gerade gibt (Bereiche ausgeschalteter Module fehlen). */
export function availableNavItems(values: SettingValues): NavItem[] {
  return NAV_ITEMS.filter((n) => !n.module || isModuleEnabled(values, n.module));
}

export const navById = (id: string): NavItem => {
  const item = NAV_ITEMS.find((n) => n.id === id);
  if (!item) throw new Error(`Unbekannter Bereich: ${id}`);
  return item;
};
