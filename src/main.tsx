import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { App } from "./app/App";
import { MiniApp } from "./features/mini/MiniApp";
import { SEASON_PREVIEW_SETTING } from "./features/season/seasons";
import { isTauri } from "./lib/api";
import { useSettings } from "./lib/store/settings";
import "./styles/global.css";

/** Das Mini-Fenster („mini“) nutzt dieselbe Oberfläche, zeigt aber nur den Mini-Modus. */
function isMiniWindow(): boolean {
  // Nur beim Entwickeln: Vorschau im Browser über „?mini“
  if (import.meta.env.DEV && !isTauri() && new URLSearchParams(window.location.search).has("mini")) return true;
  try {
    return isTauri() && getCurrentWindow().label === "mini";
  } catch {
    return false;
  }
}

// Nur beim Entwickeln: Saison-Modus über „?season=christmas“ (auch zusammen mit „?mini“)
if (import.meta.env.DEV && !isTauri()) {
  const preview = new URLSearchParams(window.location.search).get("season");
  if (preview) useSettings.setState((s) => ({ values: { ...s.values, [SEASON_PREVIEW_SETTING]: preview } }));
}

// Nur beim Entwickeln: ganze App im Browser mit Beispieldaten über „?mock“ (merkt sich der Tab)
if (import.meta.env.DEV && !isTauri()) {
  if (new URLSearchParams(window.location.search).has("mock")) sessionStorage.setItem("mock", "1");
  if (sessionStorage.getItem("mock")) await (await import("./dev/mock")).startMock();
}

const root = createRoot(document.getElementById("root")!);
// Nur beim Entwickeln: Wochenrückblick mit Beispieldaten über „?recap-demo“ (fällt im fertigen Build weg)
if (import.meta.env.DEV && !isTauri() && new URLSearchParams(window.location.search).has("achievements-demo")) {
  void import("./features/achievements/demo").then(({ seedAchievements }) => seedAchievements());
}
if (import.meta.env.DEV && !isTauri() && new URLSearchParams(window.location.search).has("game-recap-demo")) {
  void import("./features/music/recap/RecapDemo").then(async ({ gameRecapDemo }) => {
    const Demo = await gameRecapDemo();
    root.render(<Demo />);
  });
} else if (import.meta.env.DEV && !isTauri() && new URLSearchParams(window.location.search).has("recap-demo")) {
  void import("./features/music/recap/RecapDemo").then(({ RecapDemo }) => root.render(<RecapDemo />));
} else {
  root.render(<StrictMode>{isMiniWindow() ? <MiniApp /> : <App />}</StrictMode>);
}
