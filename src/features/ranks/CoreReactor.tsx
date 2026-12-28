// Der persönliche Kern: lebende Grafik aus der eigenen Spielgeschichte. Ruht bei laufendem Spiel, verstecktem Fenster,
// außerhalb des sichtbaren Bereichs und bei reduzierter Bewegung (dann ein stehendes Bild).
import { useEffect, useRef, useState } from "react";
import { useMoving } from "../../lib/hooks/useMoving";
import { RankIcon } from "./RankIcon";
import { createReactor } from "./reactor";
import { CORE_STEP, type CoreShape } from "./ranks";

const FRAME_MS = 1000 / 30;
/** Stehendes Bild: ein Moment, in dem Ringe und Funken gut verteilt sind */
const STILL_TIME = 12.4;
const IGNITE_MS = 1600;

export function CoreReactor({
  shape,
  size,
  awake = true,
  /** Zählt hoch = Überladung (Easter Egg) oder Zündung */
  burst = 0,
}: {
  shape: CoreShape;
  size: number;
  awake?: boolean;
  burst?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { moving } = useMoving();
  const [failed, setFailed] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const target = useRef({ awake, burstAt: -1e9 });
  const level = useRef(awake ? 1 : 0);
  const redraw = useRef<() => void>(() => undefined);

  useEffect(() => {
    target.current.awake = awake;
    redraw.current();
  }, [awake]);
  useEffect(() => {
    if (burst) target.current.burstAt = performance.now();
  }, [burst]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = canvas.height = Math.round(size * dpr);
    const reactor = createReactor(canvas, shape);
    if (!reactor) {
      setFailed(true);
      return;
    }
    let raf = 0;
    let last = 0;
    let onScreen = true;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < FRAME_MS - 4) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const goal = target.current.awake ? 1 : 0;
      level.current += (goal - level.current) * Math.min(1, dt * 3);
      const p = (now - target.current.burstAt) / IGNITE_MS;
      reactor.draw(now / 1000, level.current, p >= 0 && p < 1 ? (1 - p) ** 2 : 0);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (moving && onScreen && !document.hidden) raf = requestAnimationFrame(frame);
      else if (!moving) still();
    };
    const still = () => {
      level.current = target.current.awake ? 1 : 0;
      reactor.draw(STILL_TIME, level.current, 0);
    };
    redraw.current = () => !moving && still();
    const lost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
    };
    const restored = () => setEpoch((n) => n + 1);
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      sync();
    });
    observer.observe(canvas);
    sync();
    document.addEventListener("visibilitychange", sync);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      reactor.dispose();
      redraw.current = () => undefined;
    };
  }, [shape, size, moving, epoch]);

  if (failed) return <RankIcon step={CORE_STEP} size={size} locked={!awake} alive />;
  return <canvas ref={ref} className="dc-reactor" style={{ width: size, height: size }} aria-hidden />;
}

/** Kern als Bild (für „Als Bild speichern“). null ohne WebGL. */
export function renderReactor(shape: CoreShape, px: number): HTMLCanvasElement | null {
  const gl = document.createElement("canvas");
  gl.width = gl.height = px;
  const reactor = createReactor(gl, shape);
  if (!reactor) return null;
  reactor.draw(STILL_TIME, 1, 0);
  // Sofort kopieren: Der WebGL-Puffer ist nur im selben Schritt lesbar
  const copy = document.createElement("canvas");
  copy.width = copy.height = px;
  copy.getContext("2d")!.drawImage(gl, 0, 0);
  reactor.dispose();
  gl.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
  return copy;
}
