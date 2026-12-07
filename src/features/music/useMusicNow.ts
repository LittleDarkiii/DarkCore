// Was läuft gerade in Spotify? Fragt alle 3 s nach – nur solange die Ansicht offen und das Fenster sichtbar ist.
import { useEffect, useState } from "react";
import { api, isTauri } from "../../lib/api";
import type { NowPlaying } from "../../lib/types";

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
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);
  return now;
}
