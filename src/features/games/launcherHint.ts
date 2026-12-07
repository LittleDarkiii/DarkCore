// Spiele, die über einen Launcher starten, der sich dabei selbst öffnet (Riot Client, Epic Games Launcher).
import type { Game } from "../../lib/types";
import { t } from "../../lib/i18n";

export interface LauncherHint {
  launcher: string;
  text: string;
}

/** Hinweis für Spiele, die nur über ihren Launcher starten – erkannt an Herkunft oder Startziel. */
export function launcherHint(game: Pick<Game, "name" | "source" | "exePath">): LauncherHint | null {
  const target = game.exePath.toLowerCase();
  const launcher =
    game.source === "riot" || target.endsWith("riotclientservices.exe")
      ? "Riot Client"
      : game.source === "epic" || target.startsWith("com.epicgames.launcher://")
        ? "Epic Games Launcher"
        : null;
  if (!launcher) return null;
  return {
    launcher,
    text: t("{name} startet über den {launcher} – DARKCORE öffnet ihn für dich. Startet das Spiel nicht von selbst, dort auf „Spielen“ klicken. Die Spielzeit erfasst DARKCORE trotzdem automatisch.", { name: game.name, launcher }),
  };
}
