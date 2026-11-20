// Einstiegspunkt der Oberfläche: lädt Grunddaten und verdrahtet alle Seiten.
// HashRouter = Adressen wie "#/games". Funktioniert in installierten Tauri-Apps am zuverlässigsten.
import { useEffect, type ComponentType } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { ComingSoonPage } from "../features/coming-soon/ComingSoonPage";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { GameProfilePage } from "../features/games/GameProfilePage";
import { GamesPage } from "../features/games/GamesPage";
import { LaunchersPage } from "../features/launchers/LaunchersPage";
import { MonitorPage } from "../features/monitor/MonitorPage";
import { ToolsPage } from "../features/tools/ToolsPage";
import { useTimers } from "../lib/store/timers";
import { SettingsPage } from "../features/settings/SettingsPage";
import { StatisticsPage } from "../features/statistics/StatisticsPage";
import { useGames } from "../lib/store/games";
import { useSettings } from "../lib/store/settings";
import { useTracker } from "../lib/store/tracker";
import { NAV_ITEMS } from "./navigation";

/** Seiten, die bereits fertig gebaut sind. Alle anderen zeigen ihren Entwicklungsplan. */
const PAGES: Record<string, ComponentType> = {
  dashboard: DashboardPage,
  games: GamesPage,
  launchers: LaunchersPage,
  monitor: MonitorPage,
  statistics: StatisticsPage,
  tools: ToolsPage,
  settings: SettingsPage,
};

export function App() {
  const loadSettings = useSettings((s) => s.load);
  const loaded = useSettings((s) => s.loaded);
  const loadGames = useGames((s) => s.load);
  const initTracker = useTracker((s) => s.init);
  const initTimers = useTimers((s) => s.init);

  useEffect(() => {
    void loadSettings();
    void loadGames();
    void initTracker();
    void initTimers();
  }, [loadSettings, loadGames, initTracker, initTimers]);

  // Kurz warten, bis Einstellungen geladen sind – verhindert Aufflackern (z. B. Sidebar-Breite).
  if (!loaded) return null;

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          {NAV_ITEMS.map((item) => {
            const Page = PAGES[item.id];
            return (
              <Route
                key={item.id}
                path={item.path}
                element={Page ? <Page /> : <ComingSoonPage item={item} />}
              />
            );
          })}
          <Route path="/games/:id" element={<GameProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
