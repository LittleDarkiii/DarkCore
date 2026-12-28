// Darf sich etwas bewegen? Nur mit erlaubten Animationen und ohne laufendes Spiel (dann gehört die Leistung dem Spiel).
import { useEffect, useState } from "react";
import { useSetting } from "../store/settings";
import { useTracker } from "../store/tracker";

const REDUCED = "(prefers-reduced-motion: reduce)";

export function useMoving(): { moving: boolean; playing: boolean } {
  const motion = useSetting("ui.motion", "1") !== "0";
  const playing = useTracker((s) => s.status.running.length > 0);
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCED).matches);
  useEffect(() => {
    const query = window.matchMedia(REDUCED);
    const sync = () => setReduced(query.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return { moving: motion && !playing && !reduced, playing };
}
