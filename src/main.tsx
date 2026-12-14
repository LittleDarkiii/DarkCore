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

createRoot(document.getElementById("root")!).render(<StrictMode>{isMiniWindow() ? <MiniApp /> : <App />}</StrictMode>);
