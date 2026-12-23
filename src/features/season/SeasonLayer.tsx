// Partikel-Ebene der Saison-Modi: liegt im Hauptfenster und im Mini-Modus HINTER dem Inhalt und fängt keine Klicks ab.
// Hauptfenster: klebt im Scrollbereich oben fest (wie das Hintergrundbild). Mini-Modus: füllt das kleine Fenster.
import { useEffect, useRef, useState } from "react";
import { useSetting } from "../../lib/store/settings";
import { useTracker } from "../../lib/store/tracker";
import { createParticles, type ParticleSystem } from "./particles";
import { SeasonBackdrop } from "./SeasonDeco";
import type { SeasonDef } from "./seasons";
import { useSeason } from "./useSeason";
import "./season.css";

/** Höchstens rund 30 Bilder pro Sekunde – für ruhige Partikel genug und halb so teuer wie 60 */
const FRAME_MS = 1000 / 30;

export function SeasonLayer({ mini = false }: { mini?: boolean }) {
  const season = useSeason();
  const { moving, playing } = useMoving();
  if (!season) return null;
  // Feuerwerk mitten in der Explosion einzufrieren sähe kaputt aus: Während eines Spiels bleibt der Himmel leer
  const particles = !(playing && season.particles === "fireworks");
  const still = moving ? "" : " is-still";
  return mini ? (
    <div className={`dc-season is-mini${still}`} aria-hidden>
      {particles && <Particles key={season.id} season={season} moving={moving} mini />}
    </div>
  ) : (
    <div className="dc-season-host" aria-hidden>
      <div className={`dc-season${still}`}>
        {particles && <Particles key={season.id} season={season} moving={moving} />}
        <SeasonBackdrop id={season.id} />
      </div>
    </div>
  );
}

const REDUCED = "(prefers-reduced-motion: reduce)";

/** Bewegung nur, wenn Animationen erlaubt sind und kein Spiel läuft (dann gehört die Leistung dem Spiel) */
function useMoving(): { moving: boolean; playing: boolean } {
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

function Particles({ season, moving, mini = false }: { season: SeasonDef; moving: boolean; mini?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const box = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !box || !ctx) return;
    let w = 0;
    let h = 0;
    let area = 0;
    let system: ParticleSystem | null = null;
    let raf = 0;
    let timer = 0;
    let last = 0;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      system?.draw(ctx, w, h);
    };
    const resize = () => {
      if (box.clientWidth === w && box.clientHeight === h) return;
      w = box.clientWidth;
      h = box.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Neu verteilen nur bei deutlich anderer Größe, sonst springt alles beim Ziehen am Fensterrand
      if (!system || Math.abs(w * h - area) > area * 0.3) {
        area = w * h;
        system = createParticles(season.particles, { w, h, colors: season.colors, mini });
        system.still?.(w, h);
      }
      draw();
    };

    const frame = (time: number) => {
      const dt = last ? Math.min(0.1, (time - last) / 1000) : FRAME_MS / 1000;
      last = time;
      system?.step(dt, w, h);
      draw();
      // Zwischen zwei Raketen ist nichts zu sehen: bis dahin ganz ruhen
      const rest = (system?.rest?.() ?? 0) * 1000;
      if (rest > FRAME_MS) last = 0;
      schedule(Math.max(FRAME_MS - 8, rest));
    };
    const schedule = (ms: number) => {
      timer = window.setTimeout(() => (raf = requestAnimationFrame(frame)), ms);
    };
    const stop = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      last = 0;
    };
    const sync = () => {
      stop();
      if (moving && !document.hidden) schedule(0);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(box);
    resize();
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [season, mini, moving]);

  return <canvas ref={ref} className="dc-season__canvas" />;
}
