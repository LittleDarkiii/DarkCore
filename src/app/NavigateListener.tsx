// Klick auf eine Windows-Mitteilung: DARKCORE öffnet die passende Seite.
import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useNavigate } from "react-router-dom";
import { isTauri } from "../lib/api";

export function NavigateListener() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | undefined;
    let gone = false;
    void listen<string>("app://navigate", (e) => {
      if (typeof e.payload === "string" && e.payload.startsWith("/")) navigate(e.payload);
    }).then((un) => (gone ? un() : (stop = un)));
    return () => {
      gone = true;
      stop?.();
    };
  }, [navigate]);
  return null;
}
