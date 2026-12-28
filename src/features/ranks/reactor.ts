// Zeichnet den persönlichen Kern mit WebGL (ein Rechteck, ein Fragment-Shader, keine Bibliothek).
import { MAX_SPARKS, type CoreShape } from "./ranks";

const VERTEX = "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }";
const FRAGMENT = `
precision highp float;
uniform vec2 uSize;
uniform float uTime, uPulse, uHue, uAwake, uBurst, uSparks;
uniform float uFlares[24];
uniform float uRings[5];
#define TAU 6.2831853

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}
vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }

void main() {
  vec2 q = (gl_FragCoord.xy - 0.5 * uSize) / min(uSize.x, uSize.y) * 2.0;
  float r = length(q);
  // Uhr: Mitternacht oben, im Uhrzeigersinn
  float a = fract(atan(q.x, q.y) / TAU);
  float beat = pow(0.5 + 0.5 * sin(uTime * uPulse * TAU), 6.0);
  float life = uAwake * (0.9 + 0.1 * beat) + uBurst;

  vec3 warm = vec3(1.0, 0.20, 0.05), gold = vec3(1.0, 0.62, 0.16), own = mix(warm, hue(uHue), 0.6);
  vec3 c = vec3(0.0);

  // Flammen: Länge = Spielzeit in dieser Stunde
  float h = a * 24.0, flare = 0.0;
  for (int i = 0; i < 24; i++) {
    float d = abs(h - float(i) - 0.5);
    d = min(d, 24.0 - d);
    flare = max(flare, uFlares[i] * exp(-d * d * 3.2));
  }
  float n = fbm(vec2(cos(a * TAU), sin(a * TAU)) * 3.0 + vec2(0.0, uTime * 0.12) - r * 2.2 + uTime * 0.05);
  float reach = 0.46 + (0.09 + 0.33 * flare) * (0.72 + 0.5 * n) * (0.35 + 0.65 * uAwake) + 0.25 * uBurst;
  float corona = smoothstep(reach, 0.36, r) * smoothstep(0.30, 0.42, r);
  corona *= 0.45 + 0.9 * n;
  vec3 fire = mix(mix(gold, warm, smoothstep(0.37, 0.50, r)), own, smoothstep(0.48, 0.70, r));
  c += fire * corona * (1.7 * life + 0.05);

  // Ringe: je Spiel einer, Bogenlänge = Anteil
  for (int i = 0; i < 5; i++) {
    float share = uRings[i];
    if (share <= 0.0) continue;
    float fi = float(i);
    float t = uTime * (0.10 + 0.05 * fi) * (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0) + fi * 1.9;
    float tilt = 0.50 + 0.12 * fi;
    float ca = cos(fi * 1.05 + 0.5), sa = sin(fi * 1.05 + 0.5);
    vec2 e = vec2(q.x * ca + q.y * sa, (-q.x * sa + q.y * ca) / tilt);
    float er = length(e), radius = 0.29 + 0.03 * fi;
    float ea = fract((atan(e.y, e.x) - t) / TAU);
    float on = smoothstep(0.0, 0.02, ea) * smoothstep(0.18 + 0.8 * share, 0.12 + 0.8 * share, ea);
    float line = exp(-pow((er - radius) * 120.0 * (0.6 + 0.4 * tilt), 2.0));
    c += mix(gold, vec3(1.0), 0.35) * line * (0.10 + on * 0.95) * (0.25 + 0.75 * life);
  }

  // Kern: brodelnde Oberfläche
  float R = 0.215 + 0.008 * beat + 0.05 * uBurst;
  float z = sqrt(max(0.0, 1.0 - (r * r) / (R * R)));
  float boil = fbm(q / (0.35 + 0.65 * z) * 7.0 + uTime * 0.22);
  float veins = smoothstep(0.42, 0.62, boil);
  vec3 sun = mix(warm * vec3(0.85, 0.6, 0.5), gold * 1.5, clamp(veins * (0.35 + 0.65 * z) + z * z * 0.6, 0.0, 1.0)) + vec3(1.5, 1.15, 0.75) * pow(z, 3.0) * (0.35 + 0.65 * boil) * (1.0 + 0.35 * beat);
  vec3 cold = vec3(0.10, 0.10, 0.12) * (0.4 + z) + warm * 0.55 * smoothstep(0.55, 0.62, boil) * (0.35 + 0.65 * beat);
  float disc = smoothstep(R, R - 0.012, r);
  c = mix(c, mix(cold, sun, min(1.0, life)), disc);
  c += gold * exp(-pow((r - R) * 22.0, 2.0)) * 0.7 * life + own * exp(-r * 4.2) * 0.35 * life * (1.0 - disc);

  // Funken: durchgespielte Spiele
  for (int i = 0; i < ${MAX_SPARKS}; i++) {
    float fi = float(i);
    if (fi >= uSparks) break;
    float t = uTime * (0.18 + 0.03 * mod(fi, 4.0)) + fi * 2.399;
    float tilt = 0.55 + 0.3 * sin(fi * 1.7);
    vec2 o = vec2(cos(t), sin(t) * tilt) * (0.62 + 0.055 * mod(fi, 5.0));
    float s = sin(fi), k = cos(fi);
    o = vec2(o.x * k - o.y * s, o.x * s + o.y * k);
    float d = length(q - o);
    c += (gold * 0.00055 / (d * d + 0.0004) + own * 0.0022 / (d + 0.02)) * life * 0.8;
  }

  // Druckwelle beim Zünden
  float wave = 1.35 * (1.0 - uBurst);
  c += gold * exp(-pow((r - wave) * 14.0, 2.0)) * uBurst * 1.6 + vec3(1.0) * uBurst * uBurst * exp(-r * 1.6);

  c *= smoothstep(1.02, 0.80, r) * (1.0 - uBurst) + uBurst;
  c = 1.0 - exp(-c * 1.35);
  float alpha = clamp(max(max(c.r, c.g), c.b) * 1.15 + disc, 0.0, 1.0);
  gl_FragColor = vec4(c, alpha);
}`;

export interface Reactor {
  draw: (time: number, awake: number, burst: number) => void;
  dispose: () => void;
}

/** null, wenn die Grafikkarte kein WebGL anbietet – dann zeigt die Oberfläche das CORE-Icon. */
export function createReactor(canvas: HTMLCanvasElement, shape: CoreShape): Reactor | null {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power", preserveDrawingBuffer: false });
  if (!gl) return null;
  const compile = (type: number, source: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return s;
    if (import.meta.env.DEV) console.error(gl.getShaderInfoLog(s));
    return null;
  };
  const vertex = compile(gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1fv(at("uFlares"), shape.flares);
  gl.uniform1fv(at("uRings"), [...shape.rings, 0, 0, 0, 0, 0].slice(0, 5));
  gl.uniform1f(at("uSparks"), shape.sparks);
  gl.uniform1f(at("uPulse"), shape.pulse);
  gl.uniform1f(at("uHue"), shape.hue);
  const [size, time, awake, burst] = [at("uSize"), at("uTime"), at("uAwake"), at("uBurst")];
  return {
    draw: (t, a, b) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, canvas.width, canvas.height);
      gl.uniform1f(time, t);
      gl.uniform1f(awake, a);
      gl.uniform1f(burst, b);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    },
  };
}
