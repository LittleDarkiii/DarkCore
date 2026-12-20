import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { App } from "./app/App";
import { MiniApp } from "./features/mini/MiniApp";
import { isTauri } from "./lib/api";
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
