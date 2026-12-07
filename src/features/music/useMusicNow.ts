// Was läuft gerade in Spotify? Fragt alle 3 s nach – nur solange die Ansicht offen und das Fenster sichtbar ist.
// Nach einer Steuerung (Weiter/Zurück/Pause) wird zusätzlich sofort nachgefragt.
import { useEffect, useState } from "react";
import { api, isTauri } from "../../lib/api";
import type { NowPlaying } from "../../lib/types";

const REFRESH = "dc-music-refresh";

/** Alle Ansichten mit „Läuft gerade“ gleich neu laden lassen. */
export function refreshMusicNow() {
  window.dispatchEvent(new Event(REFRESH));
}

export function useMusicNow(): NowPlaying | null {
  const [now, setNow] = useState<NowPlaying | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const load = () => {
      if (document.hidden) return;
      api
        .musicNow()
        .then((n) => alive && setNow(n))
        .catch(() => undefined);
    };
    load();
    const t = window.setInterval(load, 3000);
    window.addEventListener(REFRESH, load);
    return () => {
      alive = false;
      window.clearInterval(t);
      window.removeEventListener(REFRESH, load);
    };
  }, []);
  return now;
}
