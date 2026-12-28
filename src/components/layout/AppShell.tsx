// App-Rahmen: Titelleiste oben, Sidebar links, Seiteninhalt rechts.
import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { installScrollGuard } from "../../lib/scrollGuard";
import { DashBackground } from "../../features/dashboard/DashBackground";
import { SeasonLayer } from "../../features/season/SeasonLayer";
import { AchievementUnlock } from "../../features/achievements/AchievementUnlock";
import { RankPromotion } from "../../features/ranks/RankPromotion";
import { useAppUse } from "../../features/ranks/useAppUse";
import { CommandPalette } from "../../features/palette/CommandPalette";
import { useSettings } from "../../lib/store/settings";
import { ErrorBoundary, Toaster } from "../ui";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";
import { UpdateBanner } from "./UpdateBanner";
import "./layout.css";
import { t } from "../../lib/i18n";

export function AppShell() {
  const location = useLocation();
  const { connected, error, loaded } = useSettings();
  const mainRef = useRef<HTMLElement>(null);
  useAppUse();

  // Innere Scrollbereiche scrollen erst nach einem Klick hinein (sonst scrollt die Seite weiter)
  useEffect(() => installScrollGuard(), []);

  // Jede neue Seite beginnt oben (sonst bliebe die Scroll-Position der vorigen Seite erhalten).
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="dc-shell">
      <TitleBar />
      <div className="dc-shell__body">
        <Sidebar />
        <main className="dc-main" ref={mainRef}>
          <SeasonLayer />
          {loaded && !connected && (
            <div className="dc-banner">
              {error
                ? t("Backend-Fehler: {error}", { error })
                : t("Browser-Vorschau – keine Verbindung zum Backend. Für echte Daten „npm run app“ starten.")}
            </div>
          )}
          <UpdateBanner />
          <DashBackground />
          {/* key = Pfad → bei jedem Seitenwechsel spielt die Einblend-Animation erneut. */}
          <div key={location.pathname} className="dc-page">
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <AchievementUnlock />
      <RankPromotion />
      <Toaster />
      <CommandPalette />
    </div>
  );
}
