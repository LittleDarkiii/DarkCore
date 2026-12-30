// Klick auf eine Windows-Mitteilung oder ein Befehl von außen (DarkDeck): DARKCORE öffnet die passende Seite.
import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useNavigate } from "react-router-dom";
import { api, isTauri } from "../lib/api";

export function NavigateListener() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | undefined;
    let gone = false;
    const go = (route: unknown) => {
      if (typeof route === "string" && route.startsWith("/")) navigate(route);
    };
    void listen<string>("app://navigate", (e) => go(e.payload)).then((un) => {
      if (gone) return un();
      stop = un;
      // Erst jetzt hört die Oberfläche zu: beim Start verlangte Seite abholen
      api.takePendingRoute().then(go).catch(() => {});
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, [navigate]);
  return null;
}
