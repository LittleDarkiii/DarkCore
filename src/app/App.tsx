// Einstiegspunkt der Oberfläche: lädt Grunddaten und verdrahtet alle Seiten.
// HashRouter = Adressen wie "#/games". Funktioniert in installierten Tauri-Apps am zuverlässigsten.
import { useEffect, useRef, type ComponentType } from "react";
import { api, isTauri } from "../lib/api";
import { toast } from "../lib/store/toasts";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { CommandPage } from "../features/command/CommandPage";
import { ComingSoonPage } from "../features/coming-soon/ComingSoonPage";
import { AchievementsPage } from "../features/achievements/AchievementsPage";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { GameProfilePage } from "../features/games/GameProfilePage";
import { GamesPage } from "../features/games/GamesPage";
import { CustomizationPage } from "../features/customization/CustomizationPage";
import { LaunchersPage } from "../features/launchers/LaunchersPage";
import { PerformancePage } from "../features/performance/PerformancePage";
import { ProjectPage } from "../features/projects/ProjectPage";
import { ProjectsPage } from "../features/projects/ProjectsPage";
import { MonitorPage } from "../features/monitor/MonitorPage";
import { ToolsPage } from "../features/tools/ToolsPage";
import { WatchdogPage } from "../features/watchdog/WatchdogPage";
import { QuizPage } from "../features/quiz/QuizPage";
import { MusicPage } from "../features/music/MusicPage";
import { useTimers } from "../lib/store/timers";
import { SettingsPage } from "../features/settings/SettingsPage";
import { StatisticsPage } from "../features/statistics/StatisticsPage";
import { useGames } from "../lib/store/games";
import { useSetting, useSettings } from "../lib/store/settings";
import { useCatalog } from "../lib/store/catalog";
import { useScan } from "../lib/store/scan";
import { DiscoverPage } from "../features/discovery/DiscoverPage";
import { GameDetailPage } from "../features/discovery/GameDetailPage";
import { ModsPage } from "../features/mods/ModsPage";
import { NavigateListener } from "./NavigateListener";
import { applyTheme } from "../lib/theme";
import { useGradient } from "../lib/hooks/useGradient";
import { useSeason, useSeasonClockRunner } from "../features/season/useSeason";
import { applyFont, DEFAULT_FONT, FONT_SETTING } from "../lib/fonts";
import { useAchievements } from "../lib/store/achievements";
import { useRank } from "../lib/store/rank";
import { useTracker } from "../lib/store/tracker";
import { shouldRecheckUpdates, UPDATE_RECHECK_TICK_MS, useUpdates } from "../lib/store/updates";
import { UPDATE_AUTO_SETTING } from "../features/settings/UpdateCard";
import { availableNavItems } from "./navigation";
import { LANG, LANGUAGE_SETTING, LANGUAGE_STORAGE, RESOLVED_SETTING, rememberLanguage, resolveLanguage, t } from "../lib/i18n";

/** Seiten, die bereits fertig gebaut sind. Alle anderen zeigen ihren Entwicklungsplan. */
const PAGES: Record<string, ComponentType> = {
  dashboard: DashboardPage,
  achievements: AchievementsPage,
  games: GamesPage,
  command: CommandPage,
  customization: CustomizationPage,
  launchers: LaunchersPage,
  monitor: MonitorPage,
  performance: PerformancePage,
  projects: ProjectsPage,
  statistics: StatisticsPage,
  tools: ToolsPage,
  watchdog: WatchdogPage,
  music: MusicPage,
  quiz: QuizPage,
  discover: DiscoverPage,
  mods: ModsPage,
  settings: SettingsPage,
};

export function App() {
  const loadSettings = useSettings((s) => s.load);
  const loaded = useSettings((s) => s.loaded);
  const loadGames = useGames((s) => s.load);
  const initTracker = useTracker((s) => s.init);
  const initTimers = useTimers((s) => s.init);
  const accent = useSetting("ui.accent", "#E04444");
  const gradient = useGradient();
  const theme = useSetting("ui.theme", "darkcore");
  const motion = useSetting("ui.motion", "1") !== "0";
  const font = useSetting(FONT_SETTING, DEFAULT_FONT);
  useSeasonClockRunner();
  const season = useSeason();

  // Minimiert friert DARKCORE die Oberfläche ein (Energiesparmodus). Danach verpasste Änderungen nachladen.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void useTracker.getState().refresh();
      void useTimers.getState().refresh();
      void useGames.getState().load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // Akzentfarbe, Design, Animationen und Saison-Modus sofort anwenden (auch bei Änderungen im Customization Studio)
  useEffect(() => {
    applyTheme({ accent, theme, motion, gradient, season });
  }, [accent, theme, motion, gradient, season]);

  // Schriftart (eigene Dateien werden vom Backend geladen; fehlt die Datei, bleibt der Standard)
  useEffect(() => {
    void applyFont(font, isTauri() ? api.readCustomFont : undefined).then((ok) => {
      if (!ok) toast.error(t("Die eigene Schrift konnte nicht geladen werden – es gilt die Standardschrift."));
    });
  }, [font]);

  useEffect(() => {
    void loadSettings();
    void loadGames();
    void initTracker();
    void initTimers();
    useRank.getState().init();
    void useAchievements.getState().init();
    void useScan.getState().init();
    void useCatalog.getState().init();
  }, [loadSettings, loadGames, initTracker, initTimers]);

  // Einmalig nach dem Laden: gewählte Startseite öffnen und melden, falls ein Backup wiederhergestellt wurde.
  const startPage = useSetting("ui.startPage", "dashboard");
  const startHandled = useRef(false);
  // Sprache: Datenbank (überlebt Backups) und localStorage (gilt schon vor dem Laden) abgleichen,
  // und dem Backend die aktive Sprache mitteilen (Mitteilungen, Fehlermeldungen).
  useEffect(() => {
    if (!loaded) return;
    const { values, connected, set } = useSettings.getState();
    if (!connected) return;
    const stored = values[LANGUAGE_SETTING];
    let local: string | null = null;
    try {
      local = window.localStorage.getItem(LANGUAGE_STORAGE);
    } catch {
      local = null;
    }
    if (stored && stored !== local) {
      rememberLanguage(stored);
      if (resolveLanguage(stored, navigator.language) !== LANG) {
        window.location.reload();
        return;
      }
    } else if (!stored && local) {
      void set(LANGUAGE_SETTING, local);
    }
    if (values[RESOLVED_SETTING] !== LANG) void set(RESOLVED_SETTING, LANG);
  }, [loaded]);

  useEffect(() => {
    if (!loaded || startHandled.current) return;
    startHandled.current = true;
    const target = availableNavItems(useSettings.getState().values).find((n) => n.id === startPage);
    if (target && target.path !== "/" && ["", "#", "#/"].includes(window.location.hash)) {
      window.location.hash = `#${target.path}`;
    }
    if (isTauri()) {
      api
        .wasRestored()
        .then((restored) => restored && toast.success(t("Backup erfolgreich wiederhergestellt")))
        .catch(() => undefined);
    }
  }, [loaded, startPage]);

  // Nach Updates suchen (abschaltbar): kurz nach dem Start und danach alle paar Stunden erneut.
  // DARKCORE läuft oft tagelang im Hintergrund (Autostart). Ohne Wiederholung würde ein neues Release
  // erst nach einem Neustart auffallen.
  const autoUpdate = useSetting(UPDATE_AUTO_SETTING, "1") !== "0";
  const updateChecked = useRef(false);
  useEffect(() => {
    if (!loaded || !autoUpdate || updateChecked.current || !isTauri()) return;
    updateChecked.current = true;
    const item = window.setTimeout(() => void useUpdates.getState().checkNow(), 8000);
    return () => window.clearTimeout(item);
  }, [loaded, autoUpdate]);
  useEffect(() => {
    if (!loaded || !autoUpdate || !isTauri()) return;
    const recheck = () => {
      const { status, lastChecked } = useUpdates.getState();
      if (shouldRecheckUpdates(status, lastChecked, Date.now())) void useUpdates.getState().checkNow();
    };
    // Minimiert ist die Oberfläche eingefroren (power.rs) → beim Wiederherstellen nachholen.
    const onVisible = () => document.visibilityState === "visible" && recheck();
    const timer = window.setInterval(recheck, UPDATE_RECHECK_TICK_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loaded, autoUpdate]);

  // Bereiche ausgeschalteter Module bekommen keine Route (Aufruf führt zum Dashboard).
  const settingValues = useSettings((s) => s.values);
  const navItems = availableNavItems(settingValues);

  // Kurz warten, bis Einstellungen geladen sind – verhindert Aufflackern (z. B. Sidebar-Breite).
  if (!loaded) return null;

  return (
    <HashRouter>
      <NavigateListener />
      <Routes>
        <Route element={<AppShell />}>
          {navItems.map((item) => {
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
          <Route path="/projects/:id" element={<ProjectPage />} />
          {navItems.some((n) => n.id === "discover") && <Route path="/discover/game/:ref" element={<GameDetailPage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
