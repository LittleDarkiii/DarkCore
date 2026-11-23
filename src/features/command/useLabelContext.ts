// Daten, die COMMAND für Auswahllisten und Beschriftungen braucht: Spiele, Launcher, Schnellzugriffe, Aktionen.
import { useEffect, useMemo, useState } from "react";
import { api, isTauri } from "../../lib/api";
import { useCommand } from "../../lib/store/command";
import { useGames } from "../../lib/store/games";
import { useProjects } from "../../lib/store/projects";
import type { LauncherInfo, Shortcut } from "../../lib/types";
import type { LabelContext } from "./meta";

export function useLabelContext(): LabelContext {
  const games = useGames((s) => s.games);
  const actions = useCommand((s) => s.actions);
  const projects = useProjects((s) => s.projects);
  const loadProjects = useProjects((s) => s.load);
  const [launchers, setLaunchers] = useState<LauncherInfo[]>([]);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);

  useEffect(() => {
    if (!isTauri()) return;
    void api.listLaunchers().then(setLaunchers).catch(() => undefined);
    void api.listShortcuts().then(setShortcuts).catch(() => undefined);
    void loadProjects();
  }, [loadProjects]);

  return useMemo(() => ({ games, launchers, shortcuts, actions, projects }), [games, launchers, shortcuts, actions, projects]);
}
