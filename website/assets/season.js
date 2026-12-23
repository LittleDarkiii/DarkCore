// Saison-Modi der Website: gleiche Zeiträume wie in der App (src/features/season/seasons.ts, abgeglichen in dev/season.test.js).
// Entschieden wird beim Seitenaufruf nach dem Datum des Besuchers. Es wird nichts gespeichert und nichts gesendet.
// Außerhalb der Zeiträume passiert hier nichts, auch season.css wird dann nicht geladen.

/** Ostersonntag (Meeus/Jones/Butcher) als [Monat 0–11, Tag] */
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return [Math.floor(n / 31) - 1, (n % 31) + 1];
}

/** Modus zu einem Zeitpunkt in der Ortszeit des Besuchers, sonst null */
export function seasonAt(now) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  if (m === 11 && d <= 26) return "christmas";
  if ((m === 11 && d === 31) || (m === 0 && d === 1)) return "newyear";
  if ((m === 9 && d >= 30) || (m === 10 && d === 1)) return "halloween";
  const [em, ed] = easterSunday(y);
  if (now >= new Date(y, em, ed - 2) && now < new Date(y, em, ed + 2)) return "easter";
  return null;
}

const TAU = Math.PI * 2;
const COLORS = { newyear: ["#E8B53A", "#FFF1C4", "#C98A1B"], easter: ["#F2A7C3", "#A5DDC0", "#F6E3A1"] };
const many = (n, make) => Array.from({ length: Math.round(n) }, (_, i) => make(i));
const rnd = (a, b) => a + Math.random() * (b - a);

/** Schnee und Blütenblätter: langsam fallend, unten raus, oben wieder rein */
function falling(w, h, count, size, speed, paint) {
  const list = many(count, (i) => ({ i, x: rnd(0, w), y: rnd(0, h), r: rnd(...size), v: rnd(...speed), p: rnd(0, TAU), t: rnd(0.3, 1), a: rnd(0.25, 0.7) }));
  return {
    step(dt, W, H) {
      for (const f of list) {
        f.p += dt * f.t;
        f.y += f.v * dt;
        f.x += Math.sin(f.p) * f.v * 0.35 * dt;
        if (f.y - f.r * 2 > H) { f.y = -f.r * 2; f.x = rnd(0, W); }
      }
    },
    draw(ctx) { for (const f of list) { ctx.globalAlpha = f.a; paint(ctx, f); } },
  };
}

function fireworks(w, h, small) {
  let sparks = [], wait = 0.3;
  const burst = (W, H) => {
    const x = rnd(0.06, 0.94) * W, y = rnd(0.12, 0.6) * H, color = COLORS.newyear[Math.floor(rnd(0, 3))], power = rnd(0.7, 1.3) * (small ? 70 : 105);
    const n = small ? 22 : 42;
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * TAU + rnd(0, 0.2), v = power * rnd(0.45, 1);
      sparks.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, age: 0, life: rnd(1.1, 2), color: Math.random() < 0.25 ? "#ffffff" : color });
    }
  };
  const step = (dt, W, H) => {
    wait -= dt;
    if (wait <= 0) { burst(W, H); wait = small ? rnd(2.2, 4.2) : rnd(1.3, 3); }
    const drag = Math.exp(-1.6 * dt);
    for (const s of sparks) {
      s.age += dt; s.vx *= drag; s.vy = s.vy * drag + 34 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
    }
    sparks = sparks.filter((s) => s.age < s.life);
  };
  return {
    step,
    /** Sekunden bis zur nächsten Rakete, wenn gerade keine Funken fliegen */
    rest() { if (sparks.length || wait <= 0) return 0; const pause = wait; wait = 0; return pause; },
    still(W, H) { for (let i = 0; i < (small ? 2 : 3); i++) burst(W, H); wait = 99; for (let i = 0; i < 14; i++) step(1 / 30, W, H); },
    draw(ctx) {
      ctx.lineCap = "round"; ctx.lineWidth = small ? 1.6 : 2;
      for (const s of sparks) {
        ctx.globalAlpha = Math.min(1, (1 - s.age / s.life) * 1.3) * 0.7;
        ctx.strokeStyle = s.color;
        ctx.beginPath(); ctx.moveTo(s.x - s.vx * 0.09, s.y - s.vy * 0.09); ctx.lineTo(s.x, s.y); ctx.stroke();
      }
    },
  };
}

function fog(w, h, small) {
  // Nebelschwaden einmal vormalen, danach nur noch verschieben
  const sprite = (color) => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, color); grad.addColorStop(0.5, `${color}66`); grad.addColorStop(1, `${color}00`);
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return c;
  };
  const mist = [sprite("#b8aecb"), sprite("#9a5cf0")];
  const puffs = many(small ? 6 : 13, (i) => ({ x: rnd(0, w), lift: rnd(0.45, 0.8), size: small ? rnd(0.6, 1) : rnd(0.2, 0.38), v: rnd(6, 18) * (i % 2 ? 1 : -1), a: rnd(0.1, 0.2), tint: i % 3 === 1 ? 1 : 0 }));
  const embers = many(small ? 8 : 24, () => ({ x: rnd(0, w), y: rnd(0, h), r: rnd(0.8, 2.2), v: rnd(9, 25), p: rnd(0, TAU) }));
  return {
    step(dt, W, H) {
      for (const p of puffs) {
        const half = Math.max(340, W * p.size) / 2;
        p.x += p.v * dt;
        if (p.x > W + half) p.x = -half; else if (p.x < -half) p.x = W + half;
      }
      for (const e of embers) {
        e.p += dt; e.y -= e.v * dt; e.x += Math.sin(e.p) * 8 * dt;
        if (e.y < -4) { e.y = H + 4; e.x = rnd(0, W); }
      }
    },
    draw(ctx, W, H) {
      for (const p of puffs) {
        const sw = Math.max(340, W * p.size), sh = sw * 0.36;
        ctx.globalAlpha = p.a;
        ctx.drawImage(mist[p.tint], p.x - sw / 2, H - sh * p.lift, sw, sh);
      }
      ctx.fillStyle = "#F07A22";
      for (const e of embers) {
        ctx.globalAlpha = 0.35 + 0.25 * Math.sin(e.p * 2);
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
      }
    },
  };
}

/** Auf kleinen Bildschirmen deutlich weniger Teilchen */
const PARTICLES = {
  christmas: (w, h, small) => falling(w, h, small ? 22 : Math.min(85, (w * h) / 16000), [1, small ? 2.2 : 2.7], [16, 42], (ctx, f) => {
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
  }),
  easter: (w, h, small) => falling(w, h, small ? 12 : Math.min(40, (w * h) / 32000), [2.6, 5], [11, 24], (ctx, f) => {
    ctx.fillStyle = COLORS.easter[f.i % 3]; ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r, f.r * (0.35 + 0.3 * Math.abs(Math.cos(f.p))), f.p, 0, TAU); ctx.fill();
  }),
  newyear: fireworks,
  halloween: fog,
};

/** Farben und Deko (season.css) einschalten und die Partikel hinter den Inhalt legen */
export function decorate(season) {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("season.css", import.meta.url).href;
  // Erst zeigen, wenn die Farben da sind, damit nichts ungestaltet aufblitzt
  css.onload = () => {
    document.documentElement.dataset.season = season;
    startParticles(season);
  };
  document.head.append(css);
}

function startParticles(season) {
  const layer = document.createElement("div");
  layer.className = "season";
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = "<canvas></canvas><i></i><i></i><i></i>";
  document.body.append(layer);

  const canvas = layer.firstChild, ctx = canvas.getContext("2d");
  if (!ctx) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let w = 0, h = 0, system = null, timer = 0, raf = 0, last = 0;

  const draw = () => { ctx.clearRect(0, 0, w, h); system.draw(ctx, w, h); ctx.globalAlpha = 1; };
  const resize = () => {
    const W = layer.clientWidth, H = layer.clientHeight;
    if (!W || !H || (W === w && H === h)) return;
    const small = W < 760, dpr = Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5);
    // Nur bei neuer Breite neu verteilen: Auf dem Handy ändert schon die Adressleiste die Höhe
    const fresh = !system || W !== w;
    w = W; h = H;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (fresh) { system = PARTICLES[season](w, h, small); if (calm.matches) system.still?.(w, h); }
    draw();
  };
  // Höchstens rund 30 Bilder pro Sekunde, zwischen zwei Raketen gar keine
  const next = (ms) => { timer = setTimeout(() => { raf = requestAnimationFrame(frame); }, ms); };
  const frame = (time) => {
    system.step(last ? Math.min(0.1, (time - last) / 1000) : 1 / 30, w, h);
    last = time;
    draw();
    const rest = (system.rest?.() ?? 0) * 1000;
    if (rest > 33) last = 0;
    next(Math.max(25, rest));
  };
  const sync = () => {
    clearTimeout(timer); cancelAnimationFrame(raf); last = 0;
    if (!calm.matches && !document.hidden && system) next(0);
  };
  new ResizeObserver(resize).observe(layer);
  resize();
  sync();
  document.addEventListener("visibilitychange", sync);
  calm.addEventListener("change", sync);
}

if (typeof document !== "undefined") {
  const season = seasonAt(new Date());
  if (season) decorate(season);
}
