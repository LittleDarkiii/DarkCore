// Partikel der Saison-Modi: kleine, reine Zeichenroutinen für eine Leinwand (Canvas).
// Bewusst sparsam: wenige Teilchen, keine Unschärfe-Filter, Nebel als einmal vorgezeichnetes Bild.
// Neue Art ergänzen: Funktion schreiben und unten in PARTICLES eintragen.

export interface ParticleSystem {
  /** Um `dt` Sekunden weiterrechnen */
  step: (dt: number, w: number, h: number) => void;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  /** Pause nehmen: Sekunden, in denen gerade nichts zu sehen ist – so lange ruht die Schleife ganz (0 = keine Pause) */
  rest?: () => number;
  /** Vorspulen, damit das Standbild (Animationen aus, Spiel läuft) nicht leer ist */
  still?: (w: number, h: number) => void;
}

interface Options {
  w: number;
  h: number;
  colors: readonly string[];
  /** Kleines Fenster (Mini-Modus): weniger und kleinere Teilchen */
  mini: boolean;
  random?: () => number;
}

const TAU = Math.PI * 2;

/** Wie viele Teilchen zur Fläche passen – mit fester Obergrenze, damit große Monitore nicht mehr kosten */
export const countFor = (w: number, h: number, perArea: number, min: number, max: number) =>
  Math.round(Math.min(max, Math.max(min, (w * h) / perArea)));

/** Langsam fallende Teilchen, die unten verschwinden und oben neu beginnen (Schnee, Blütenblätter) */
function falling({ w, h, mini, random = Math.random }: Options, count: number, size: [number, number], speed: [number, number], paint: (ctx: CanvasRenderingContext2D, p: Falling) => void): ParticleSystem {
  const between = ([a, b]: [number, number]) => a + random() * (b - a);
  const scale = mini ? 0.7 : 1;
  const list: Falling[] = Array.from({ length: count }, (_, index) => {
    const r = between(size) * scale;
    return { index, x: random() * w, y: random() * h, r, v: between(speed) * scale * (0.6 + r / size[1] / 2), phase: random() * TAU, turn: 0.3 + random() * 0.7, alpha: (0.3 + random() * 0.55) * (mini ? 0.6 : 1) };
  });
  return {
    step(dt, width, height) {
      for (const p of list) {
        p.phase += dt * p.turn;
        p.y += p.v * dt;
        p.x += Math.sin(p.phase) * p.v * 0.35 * dt;
        if (p.y - p.r * 2 > height) {
          p.y = -p.r * 2;
          p.x = random() * width;
        }
      }
    },
    draw(ctx) {
      for (const p of list) paint(ctx, p);
      ctx.globalAlpha = 1;
    },
  };
}
interface Falling {
  index: number;
  x: number;
  y: number;
  r: number;
  v: number;
  phase: number;
  turn: number;
  alpha: number;
}

function snow(o: Options): ParticleSystem {
  const count = o.mini ? countFor(o.w, o.h, 3500, 8, 22) : countFor(o.w, o.h, 11000, 30, 130);
  return falling(o, count, [1, 2.8], [18, 46], (ctx, p) => {
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fill();
  });
}

function petals(o: Options): ParticleSystem {
  const count = o.mini ? countFor(o.w, o.h, 6000, 5, 12) : countFor(o.w, o.h, 26000, 16, 55);
  return falling(o, count, [2.6, 5], [12, 26], (ctx, p) => {
    ctx.globalAlpha = p.alpha * (o.mini ? 1.2 : 0.8);
    ctx.fillStyle = o.colors[p.index % o.colors.length]!;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r, p.r * (0.35 + 0.3 * Math.abs(Math.cos(p.phase))), p.phase, 0, TAU);
    ctx.fill();
  });
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  color: string;
}

function fireworks({ colors, mini, random = Math.random }: Options): ParticleSystem {
  let sparks: Spark[] = [];
  let wait = 0.2;
  const perBurst = mini ? 14 : 44;
  const burst = (width: number, height: number) => {
    const x = (0.06 + random() * 0.88) * width;
    const y = (mini ? 0.25 + random() * 0.5 : 0.06 + random() * 0.5) * height;
    const color = colors[Math.floor(random() * colors.length)]!;
    const power = (mini ? 55 : 95) * (0.7 + random() * 0.6);
    for (let i = 0; i < perBurst; i++) {
      const angle = (i / perBurst) * TAU + random() * 0.2;
      const v = power * (0.45 + random() * 0.55);
      sparks.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, age: 0, life: 1.1 + random() * 0.9, color: random() < 0.25 ? "#ffffff" : color });
    }
  };
  const step = (dt: number, width: number, height: number) => {
    wait -= dt;
    if (wait <= 0) {
      burst(width, height);
      wait = mini ? 2.5 + random() * 3 : 0.9 + random() * 1.8;
    }
    const drag = Math.exp(-1.6 * dt);
    for (const s of sparks) {
      s.age += dt;
      s.vx *= drag;
      s.vy = s.vy * drag + (mini ? 14 : 34) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    sparks = sparks.filter((s) => s.age < s.life);
  };
  return {
    step,
    rest() {
      if (sparks.length || wait <= 0) return 0;
      const pause = wait;
      wait = 0;
      return pause;
    },
    still(width, height) {
      for (let i = 0; i < (mini ? 1 : 4); i++) burst(width, height);
      wait = 99;
      for (let i = 0; i < 12; i++) step(1 / 30, width, height);
      wait = 0.5;
    },
    draw(ctx) {
      ctx.lineCap = "round";
      ctx.lineWidth = mini ? 1.2 : 2;
      for (const s of sparks) {
        const left = 1 - s.age / s.life;
        ctx.globalAlpha = Math.min(1, left * 1.3) * 0.9;
        ctx.strokeStyle = s.color;
        ctx.beginPath();
        // kurzer Schweif entgegen der Flugrichtung
        ctx.moveTo(s.x - s.vx * 0.09, s.y - s.vy * 0.09);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  };
}

function fog({ w, h, colors, mini, random = Math.random }: Options): ParticleSystem {
  const puffs = Array.from({ length: mini ? 4 : 14 }, (_, i) => ({
    x: random() * w,
    lift: random(),
    size: (mini ? 0.5 : 0.26) * (0.8 + random() * 0.6),
    v: (mini ? 4 : 13) * (0.5 + random()) * (i % 2 ? 1 : -1),
    alpha: 0.1 + random() * 0.1,
    tint: i % 3,
  }));
  const embers = Array.from({ length: mini ? 5 : countFor(w, h, 45000, 10, 30) }, () => ({ x: random() * w, y: random() * h, r: 0.8 + random() * 1.4, v: 9 + random() * 16, phase: random() * TAU }));
  let sprites: HTMLCanvasElement[] | null = null;
  // Nebelschwaden nur einmal malen, danach wird nur noch dieses Bild verschoben
  const sprite = (color: string) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, color);
    grad.addColorStop(0.5, `${color}66`);
    grad.addColorStop(1, `${color}00`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return c;
  };
  return {
    step(dt, width, height) {
      for (const p of puffs) {
        const half = (width * p.size) / 2 + 40;
        p.x += p.v * dt;
        if (p.x > width + half) p.x = -half;
        if (p.x < -half) p.x = width + half;
      }
      for (const e of embers) {
        e.phase += dt;
        e.y -= e.v * dt;
        e.x += Math.sin(e.phase) * 8 * dt;
        if (e.y < -4) {
          e.y = height + 4;
          e.x = random() * width;
        }
      }
    },
    draw(ctx, width, height) {
      // heller Dunst, dazwischen die zweite Farbe
      sprites ??= [sprite("#b8aecb"), sprite(colors[1]!), sprite("#b8aecb")];
      for (const p of puffs) {
        const sw = Math.max(mini ? 120 : 340, width * p.size);
        const sh = sw * 0.36;
        ctx.globalAlpha = p.alpha;
        ctx.drawImage(sprites[p.tint]!, p.x - sw / 2, height - sh * (0.45 + p.lift * 0.35), sw, sh);
      }
      ctx.fillStyle = colors[0]!;
      for (const e of embers) {
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(e.phase * 2);
        ctx.beginPath();
        ctx.arc(e.x, e.y, mini ? e.r * 0.7 : e.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };
}

const PARTICLES = { snow, fireworks, petals, fog } satisfies Record<string, (o: Options) => ParticleSystem>;
export type ParticleKind = keyof typeof PARTICLES;

export const createParticles = (kind: ParticleKind, options: Options): ParticleSystem => PARTICLES[kind](options);
