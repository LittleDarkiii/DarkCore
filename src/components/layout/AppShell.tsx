// App-Rahmen: Titelleiste oben, Sidebar links, Seiteninhalt rechts.
import { Outlet, useLocation } from "react-router-dom";
import { useSettings } from "../../lib/store/settings";
import { ErrorBoundary, Toaster } from "../ui";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";
import "./layout.css";

export function AppShell() {
  const location = useLocation();
  const { connected, error, loaded } = useSettings();

  return (
    <div className="dc-shell">
      <TitleBar />
      <div className="dc-shell__body">
        <Sidebar />
        <main className="dc-main">
          {loaded && !connected && (
            <div className="dc-banner">
              {error
                ? `Backend-Fehler: ${error}`
                : "Browser-Vorschau – keine Verbindung zum Backend. Für echte Daten „npm run app“ starten."}
            </div>
          )}
          {/* key = Pfad → bei jedem Seitenwechsel spielt die Einblend-Animation erneut. */}
          <div key={location.pathname} className="dc-page">
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <Toaster />
    </div>
  );
}
