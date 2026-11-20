// Einstiegspunkt der Oberfläche: lädt Einstellungen und verdrahtet alle Seiten.
// HashRouter = Adressen wie "#/games". Funktioniert in installierten Tauri-Apps am zuverlässigsten.
import { useEffect, type ComponentType } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { ComingSoonPage } from "../features/coming-soon/ComingSoonPage";
import { useSettings } from "../lib/store/settings";
import { NAV_ITEMS } from "./navigation";

/** Seiten, die bereits fertig gebaut sind. Alle anderen zeigen ihren Entwicklungsplan. */
const PAGES: Record<string, ComponentType> = {
  dashboard: DashboardPage,
  settings: SettingsPage,
};

export function App() {
  const load = useSettings((s) => s.load);
  const loaded = useSettings((s) => s.loaded);

  useEffect(() => {
    void load();
  }, [load]);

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
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
