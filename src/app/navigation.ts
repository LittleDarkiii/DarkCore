// Zentrale Liste aller Bereiche. Sidebar UND Router lesen hieraus –
// ein neuer Bereich muss also nur hier eingetragen werden.
import type { LucideIcon } from "lucide-react";
import { isModuleEnabled } from "../lib/modules";
import type { ModuleId, Settings as SettingValues } from "../lib/types";
import {
  BarChart3,
  Gamepad2,
  Gauge,
  CircleQuestionMark,
  Compass,
  Headphones,
  LayoutDashboard,
  Palette,
  Puzzle,
  Radar,
  Rocket,
  Settings,
  Activity,
  Award,
  FolderKanban,
  Workflow,
  Wrench,
} from "lucide-react";
import { t } from "../lib/i18n";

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
    label: t("Dashboard"),
    icon: LayoutDashboard,
    group: "Übersicht",
    phase: 2,
    summary: t("Deine Kommandozentrale."),
    planned: [],
  },
  {
    id: "statistics",
    path: "/statistics",
    label: t("Statistiken"),
    icon: BarChart3,
    group: "Übersicht",
    phase: 5,
    summary: t("Dein persönliches Statistikzentrum – alles lokal erfasst."),
    planned: [
      t("Gesamtspielzeit und Spielzeit pro Spiel"),
      t("Tages-, Wochen- und Monatsauswertungen"),
      t("Gaming-Historie und meistgespielte Spiele"),
      t("Persönliche Rekorde"),
      t("Automatische Erfassung über laufende Prozesse oder manuelle Einträge"),
    ],
  },
  {
    id: "achievements",
    path: "/achievements",
    label: t("Erfolge"),
    icon: Award,
    group: "Übersicht",
    phase: 11,
    summary: t("Deine Erfolge aus allen Launchern."),
    planned: [],
  },
  {
    id: "games",
    path: "/games",
    label: t("My Games"),
    icon: Gamepad2,
    group: "Bibliothek",
    phase: 3,
    summary: t("Deine komplette Spielebibliothek mit eigenen Profilseiten."),
    planned: [
      t("Spiele hinzufügen, bearbeiten und löschen"),
      t("Cover, Beschreibung, Installationspfad und EXE"),
      t("Kategorien, Favoriten, Suche und Filter"),
      t("Spiele direkt aus DARKCORE starten"),
      t("Game Profiles mit Notizen und Statistiken"),
    ],
  },
  {
    id: "discover",
    path: "/discover",
    label: "Discovery",
    icon: Compass,
    group: "Bibliothek",
    phase: 15,
    summary: t("Neue Spiele entdecken, Wunschliste und Preise"),
    planned: [],
    module: "discovery",
  },
  {
    id: "mods",
    path: "/mods",
    label: "Mods",
    icon: Puzzle,
    group: "Bibliothek",
    phase: 15,
    summary: t("Mods installieren, Profile, Backups und Konflikte"),
    planned: [],
    module: "mods",
  },
  {
    id: "launchers",
    path: "/launchers",
    label: t("Launcher"),
    icon: Rocket,
    group: "Bibliothek",
    phase: 6,
    summary: t("Alle Gaming-Launcher an einem Ort."),
    planned: [
      "Steam, Riot Client, Epic Games, Ubisoft Connect, EA App",
      t("Automatische Erkennung der Installationspfade"),
      t("Launcher direkt starten"),
    ],
  },
  {
    id: "monitor",
    path: "/monitor",
    label: t("PC Monitor"),
    icon: Activity,
    group: "System",
    phase: 4,
    summary: t("Echte Live-Werte deiner Hardware."),
    planned: [
      t("CPU: Auslastung, Takt, Temperatur (falls verfügbar)"),
      t("GPU: Auslastung, Temperatur, VRAM, Takt (NVIDIA NVML)"),
      t("RAM: Gesamt, belegt, frei"),
      t("Datenträger und Netzwerk (Download/Upload)"),
      t("Live-Diagramme"),
    ],
  },
  {
    id: "performance",
    path: "/performance",
    label: t("Performance"),
    icon: Gauge,
    group: "System",
    phase: 7,
    summary: t("Hardware-Verläufe über Zeit."),
    planned: [
      t("Auslastungsverläufe für CPU, GPU und RAM"),
      t("Temperatur- und Netzwerkdiagramme"),
      t("Vorbereitet für späteres FPS-Tracking"),
    ],
  },
  {
    id: "music",
    path: "/music",
    label: t("Musik"),
    icon: Headphones,
    group: "Bibliothek",
    phase: 13,
    summary: t("Hörzeit, Lieblingssongs und Künstler – aus Spotify und anderen Playern."),
    planned: [],
    module: "music",
  },
  {
    id: "quiz",
    path: "/quiz",
    label: t("Quiz"),
    icon: CircleQuestionMark,
    group: "Bibliothek",
    phase: 14,
    summary: t("Fragen über Spiele, deine Musik und dein Gaming"),
    planned: [],
    module: "quiz",
  },
  {
    id: "watchdog",
    path: "/watchdog",
    label: t("Systemwächter"),
    icon: Radar,
    group: "System",
    phase: 11,
    summary: t("Warnungen bei Hitze, vollem Speicher und knappem Platz."),
    planned: [],
    module: "watchdog",
  },
  {
    id: "tools",
    path: "/tools",
    label: t("Quick Tools"),
    icon: Wrench,
    group: "Werkzeuge",
    phase: 6,
    summary: t("Praktische Helfer für zwischendurch."),
    planned: [
      t("Notizblock, Gaming-Timer, Taschenrechner"),
      t("Screenshot-Verwaltung"),
      t("Ordner-Schnellzugriffe und Discord-Verknüpfung"),
      t("Eigene Schnellzugriffe"),
    ],
  },
  {
    id: "projects",
    path: "/projects",
    label: t("Projekte"),
    icon: FolderKanban,
    group: "Werkzeuge",
    phase: 12,
    summary: t("Gaming-Projekte mit Aufgaben, Notizen, Ordnern und Links."),
    planned: [],
  },
  {
    id: "command",
    path: "/command",
    label: "COMMAND",
    icon: Workflow,
    group: "Werkzeuge",
    phase: 11,
    summary: t("Eigene Aktionen und Automatisierungen."),
    planned: [],
    module: "command",
  },
  {
    id: "customization",
    path: "/customization",
    label: t("Customization"),
    icon: Palette,
    group: "Anpassen",
    phase: 7,
    summary: t("Gestalte DARKCORE nach deinem Geschmack."),
    planned: [
      t("Widgets verwalten, verschieben, in der Größe ändern"),
      t("Dashboard-Layouts speichern"),
      t("Akzentfarben und Designs"),
      t("Sidebar anpassen"),
    ],
  },
  {
    id: "settings",
    path: "/settings",
    label: t("Einstellungen"),
    icon: Settings,
    group: "Anpassen",
    phase: 8,
    summary: t("Allgemeine Einstellungen und App-Informationen."),
    planned: [
      t("Autostart und Benachrichtigungen"),
      t("Sprache und Themes"),
      t("Datensicherung und Wiederherstellung"),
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
