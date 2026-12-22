// Zuschaltbare Module: Beschreibung für die Oberfläche und zentraler Zugriff auf ihren Zustand.
// Der Zustand steht in den Einstellungen („module.<id>“ = "1"). Fehlt er, ist das Modul AUS.
// Geschaltet wird nur über `setModuleEnabled` – das Backend startet/stoppt dabei die Hintergrund-Dienste.
import type { LucideIcon } from "lucide-react";
import { CircleQuestionMark, Headphones, Radar, Workflow } from "lucide-react";
import { api, isTauri } from "./api";
import { useSettings } from "./store/settings";
import type { ModuleId, Settings } from "./types";
import { t } from "./i18n";

export interface ModuleInfo {
  id: ModuleId;
  name: string;
  tagline: string;
  icon: LucideIcon;
  /** Was das Modul kann – kurz und ohne Fachbegriffe. */
  features: string[];
  /** Was im Hintergrund passiert, solange es eingeschaltet ist (Transparenz). */
  background: string;
}

export const MODULES: ModuleInfo[] = [
  {
    id: "command",
    name: "COMMAND",
    tagline: t("Eigene Aktionen und Automatisierungen"),
    icon: Workflow,
    features: [
      t("Aktionen aus mehreren Schritten: Spiele, Launcher, Programme, Links, Timer …"),
      t("Automatisch beim Start oder Ende eines Spiels"),
      t("Verlauf aller Ausführungen"),
    ],
    background: t("Wartet auf Spielstart und -ende und führt deine Aktionen aus. Ohne Aktionen passiert nichts."),
  },
  {
    id: "watchdog",
    name: t("Systemwächter"),
    tagline: t("Warnt bei Hitze, vollem Speicher und knappem Platz"),
    icon: Radar,
    features: [
      t("Temperaturwarnungen für CPU und Grafikkarte"),
      t("Warnung bei hoher RAM-Auslastung und wenig Speicherplatz"),
      t("Grenzwerte selbst festlegen"),
    ],
    background: t("Nutzt die vorhandenen Messwerte des PC Monitors (alle 5 Sekunden)."),
  },
  {
    id: "music",
    name: t("Musik"),
    tagline: t("Hörzeit, Lieblingssongs und Künstler aus Spotify & Co."),
    icon: Headphones,
    features: [
      t("Hörzeit pro Tag, Woche, Monat und Jahr"),
      t("Meistgehörte Songs und Künstler"),
      t("„Läuft gerade“-Widget und Musik beim Zocken im Spielprofil"),
    ],
    background: t("Liest alle 5 Sekunden, was Spotify oder ein anderer Player an Windows meldet – ohne Konto, nichts verlässt deinen PC."),
  },
  {
    id: "quiz",
    name: t("Quiz"),
    tagline: t("Fragen über Spiele, deine Musik und dein Gaming"),
    icon: CircleQuestionMark,
    features: [
      t("Minecraft, VALORANT, Fortnite und Gaming allgemein"),
      t("Persönliche Quiz aus deiner Spielzeit, deinen Erfolgen und deiner Musik"),
      t("Rekorde und Ergebnis als Bild teilen"),
    ],
    background: t("Läuft nur, solange die Seite offen ist. Alles bleibt auf deinem PC."),
  },
];

export const moduleSetting = (id: ModuleId): string => `module.${id}`;

export const isModuleEnabled = (values: Settings, id: ModuleId): boolean => values[moduleSetting(id)] === "1";

/** Ist das Modul eingeschaltet? (reagiert sofort auf Änderungen) */
export function useModuleEnabled(id: ModuleId): boolean {
  return useSettings((s) => isModuleEnabled(s.values, id));
}

/** Modul schalten: Backend schaltet den Dienst, danach den gemeinsamen Einstellungs-Speicher angleichen. */
export async function setModuleEnabled(id: ModuleId, enabled: boolean): Promise<void> {
  if (isTauri()) await api.setModuleEnabled(id, enabled);
  useSettings.setState((s) => ({ values: { ...s.values, [moduleSetting(id)]: enabled ? "1" : "0" } }));
}
