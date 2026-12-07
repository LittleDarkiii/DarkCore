// COMMAND: Symbole, Schritt-Arten und verständliche Beschriftungen.
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Coffee,
  ExternalLink,
  FolderKanban,
  FileCode2,
  FolderOpen,
  Gamepad2,
  Headphones,
  Hourglass,
  Link2,
  Monitor,
  Moon,
  Music,
  Play,
  Rocket,
  Timer,
  Trophy,
  Workflow,
  Zap,
} from "lucide-react";
import type { CommandAction, CommandStep, CommandStepType, Game, LauncherInfo, ProjectSummary, Shortcut } from "../../lib/types";
import { t } from "../../lib/i18n";

/** Symbole, die eine Aktion haben kann (müssen zur Liste im Backend passen). */
export const ACTION_ICONS: Record<string, LucideIcon> = {
  zap: Zap,
  gamepad: Gamepad2,
  rocket: Rocket,
  play: Play,
  timer: Timer,
  bell: Bell,
  music: Music,
  monitor: Monitor,
  moon: Moon,
  coffee: Coffee,
  trophy: Trophy,
  headphones: Headphones,
};

export const actionIcon = (name: string): LucideIcon => ACTION_ICONS[name] ?? Zap;

export interface StepTypeInfo {
  type: CommandStepType;
  label: string;
  hint: string;
  icon: LucideIcon;
  create: () => CommandStep;
}

/** Alle Schritt-Arten in der Reihenfolge, in der sie zur Auswahl stehen. */
export const STEP_TYPES: StepTypeInfo[] = [
  { type: "launchGame", label: t("Spiel starten"), hint: t("Ein Spiel aus deiner Bibliothek"), icon: Gamepad2, create: () => ({ type: "launchGame", gameId: 0 }) },
  { type: "launchLauncher", label: t("Launcher starten"), hint: t("Steam, Riot Client, Epic …"), icon: Rocket, create: () => ({ type: "launchLauncher", launcherId: "" }) },
  { type: "openShortcut", label: t("Schnellzugriff"), hint: t("Einer deiner Schnellzugriffe"), icon: Link2, create: () => ({ type: "openShortcut", shortcutId: 0 }) },
  { type: "startProgram", label: t("Programm oder Datei"), hint: t("Programm, Verknüpfung oder Skript"), icon: FileCode2, create: () => ({ type: "startProgram", path: "", args: "" }) },
  { type: "openUrl", label: t("Link öffnen"), hint: t("Webseite oder discord://, steam:// …"), icon: ExternalLink, create: () => ({ type: "openUrl", url: "https://" }) },
  { type: "openFolder", label: t("Ordner öffnen"), hint: t("Im Explorer anzeigen"), icon: FolderOpen, create: () => ({ type: "openFolder", path: "" }) },
  { type: "startTimer", label: t("Timer starten"), hint: t("Gaming-Timer mit Erinnerung"), icon: Timer, create: () => ({ type: "startTimer", label: "", minutes: 60 }) },
  { type: "notify", label: t("Benachrichtigung"), hint: t("Eigene Windows-Mitteilung"), icon: Bell, create: () => ({ type: "notify", title: "", message: "" }) },
  { type: "wait", label: t("Warten"), hint: t("Pause bis zum nächsten Schritt"), icon: Hourglass, create: () => ({ type: "wait", seconds: 10 }) },
  { type: "runAction", label: t("Andere Aktion"), hint: t("Eine deiner Aktionen ausführen"), icon: Workflow, create: () => ({ type: "runAction", actionId: 0 }) },
  { type: "openProject", label: t("Projekt öffnen"), hint: t("Ordner und Links eines Projekts"), icon: FolderKanban, create: () => ({ type: "openProject", projectId: 0 }) },
];

export const stepInfo = (type: CommandStepType): StepTypeInfo => STEP_TYPES.find((s) => s.type === type) ?? STEP_TYPES[0];

const SCRIPT_EXT = ["ps1", "bat", "cmd"];
export const isScriptPath = (path: string): boolean => SCRIPT_EXT.includes(path.split(".").pop()?.toLowerCase() ?? "");
const fileName = (path: string): string => path.split(/[\\/]/).pop() || path;

export interface LabelContext {
  games: Game[];
  launchers: LauncherInfo[];
  shortcuts: Shortcut[];
  actions: CommandAction[];
  projects: ProjectSummary[];
}

/** Kurze, verständliche Beschreibung eines Schritts (passt zur Beschriftung im Verlauf). */
export function stepLabel(step: CommandStep, ctx: LabelContext): string {
  switch (step.type) {
    case "launchGame":
      return t("Spiel starten: {value}", { value: ctx.games.find((g) => g.id === step.gameId)?.name ?? "–" });
    case "launchLauncher":
      return t("Launcher starten: {value}", { value: ctx.launchers.find((l) => l.id === step.launcherId)?.name ?? "–" });
    case "openShortcut":
      return t("Schnellzugriff: {value}", { value: ctx.shortcuts.find((s) => s.id === step.shortcutId)?.name ?? "–" });
    case "startProgram":
      return `${isScriptPath(step.path) ? t("Skript ausführen") : t("Programm starten")}: ${fileName(step.path) || "–"}`;
    case "openUrl":
      return t("Link öffnen: {url}", { url: step.url });
    case "openFolder":
      return t("Ordner öffnen: {value}", { value: fileName(step.path) || "–" });
    case "startTimer":
      return t("Timer starten: {minutes} Min.", { minutes: step.minutes });
    case "notify":
      return t("Benachrichtigung: {value}", { value: step.title || "–" });
    case "wait":
      return t("{seconds} Sekunden warten", { seconds: step.seconds });
    case "runAction":
      return t("Aktion ausführen: {value}", { value: ctx.actions.find((a) => a.id === step.actionId)?.name ?? "–" });
    case "openProject":
      return t("Projekt öffnen: {value}", { value: ctx.projects.find((p) => p.id === step.projectId)?.name ?? "–" });
  }
}
