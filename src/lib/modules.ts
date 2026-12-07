// Zuschaltbare Module: Beschreibung für die Oberfläche und zentraler Zugriff auf ihren Zustand.
// Der Zustand steht in den Einstellungen („module.<id>“ = "1"). Fehlt er, ist das Modul AUS.
// Geschaltet wird nur über `setModuleEnabled` – das Backend startet/stoppt dabei die Hintergrund-Dienste.
import type { LucideIcon } from "lucide-react";
import { Headphones, Radar, Workflow } from "lucide-react";
import { api, isTauri } from "./api";
import { useSettings } from "./store/settings";
import type { ModuleId, Settings } from "./types";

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
    tagline: "Eigene Aktionen und Automatisierungen",
    icon: Workflow,
    features: [
      "Aktionen aus mehreren Schritten: Spiele, Launcher, Programme, Links, Timer …",
      "Automatisch beim Start oder Ende eines Spiels",
      "Verlauf aller Ausführungen",
    ],
    background: "Wartet auf Spielstart und -ende und führt deine Aktionen aus. Ohne Aktionen passiert nichts.",
  },
  {
    id: "watchdog",
    name: "Systemwächter",
    tagline: "Warnt bei Hitze, vollem Speicher und knappem Platz",
    icon: Radar,
    features: [
      "Temperaturwarnungen für CPU und Grafikkarte",
      "Warnung bei hoher RAM-Auslastung und wenig Speicherplatz",
      "Grenzwerte selbst festlegen",
    ],
    background: "Nutzt die vorhandenen Messwerte des PC Monitors (alle 5 Sekunden).",
  },
  {
    id: "music",
    name: "Musik",
    tagline: "Spotify-Hörzeit, Lieblingssongs und Künstler",
    icon: Headphones,
    features: [
      "Hörzeit pro Tag, Woche, Monat und Jahr",
      "Meistgehörte Songs und Künstler",
      "„Läuft gerade“-Widget und Musik beim Zocken im Spielprofil",
    ],
    background: "Liest alle 5 Sekunden, was die Spotify-App für Windows abspielt – ohne Spotify-Konto, nichts verlässt deinen PC.",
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
