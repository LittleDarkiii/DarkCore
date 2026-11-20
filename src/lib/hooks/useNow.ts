import { useEffect, useState } from "react";

/**
 * Liefert die aktuelle Uhrzeit und aktualisiert sie im angegebenen Takt.
 * Wird das Fenster minimiert/versteckt, pausiert der Timer (spart CPU beim Spielen).
 */
export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: number | undefined;
    const start = () => {
      setNow(new Date());
      timer = window.setInterval(() => setNow(new Date()), intervalMs);
    };
    const stop = () => window.clearInterval(timer);
    const onVisibility = () => (document.hidden ? stop() : start());

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs]);

  return now;
}
