import { t } from "./i18n";
// Laufzeit-Design: Akzentfarbe, Hintergrund-Design und Animationen.
// Setzt die CSS-Variablen aus tokens.css neu – alle Komponenten übernehmen das automatisch.

export interface AccentPreset {
  id: string;
  name: string;
  hex: string;
}

/** Vorauswahl – alle mit ausreichendem Kontrast zur Kartenfläche geprüft (≥ 4:1). */
export const ACCENTS: AccentPreset[] = [
  { id: "core", name: t("Core-Rot"), hex: "#E04444" },
  { id: "ember", name: t("Glut"), hex: "#E8743B" },
  { id: "gold", name: "Gold", hex: "#D9A030" },
  { id: "toxic", name: "Toxic", hex: "#2FB872" },
  { id: "ice", name: t("Eis"), hex: "#1FB5B0" },
  { id: "cobalt", name: t("Kobalt"), hex: "#3D8BEF" },
  { id: "void", name: "Void", hex: "#8B5CF6" },
  { id: "neon", name: "Neon", hex: "#E0458F" },
];

// ── Farbverläufe ─────────────────────────────────────────────

/** „1“ = Verlauf statt einfarbig. Die einfarbige Wahl (ui.accent) bleibt dabei gespeichert. */
export const GRADIENT_ON_SETTING = "ui.gradient.on";
/** Zwei oder drei Farben, z. B. „#5eead4,#a78bfa,#f472b6“ */
export const GRADIENT_SETTING = "ui.gradient";

export interface GradientPreset {
  id: string;
  name: string;
  stops: string[];
}

/** Vorauswahl – jede Farbe ist auf den Karten und mit der Schrift darauf gut lesbar (siehe theme.test.ts). */
export const GRADIENTS: GradientPreset[] = [
  { id: "aurora", name: t("Polarlicht"), stops: ["#5EEAD4", "#A78BFA", "#F472B6"] },
  { id: "sunset", name: t("Sonnenuntergang"), stops: ["#FDBA4D", "#FB7185", "#C084FC"] },
  { id: "lava", name: "Lava", stops: ["#FACC15", "#F97316", "#EF4444"] },
  { id: "ocean", name: t("Ozean"), stops: ["#67E8F9", "#38BDF8", "#818CF8"] },
  { id: "jungle", name: t("Dschungel"), stops: ["#BEF264", "#34D399", "#22D3EE"] },
  { id: "candy", name: t("Zuckerwatte"), stops: ["#F9A8D4", "#C4B5FD", "#93C5FD"] },
  { id: "synthwave", name: "Synthwave", stops: ["#22D3EE", "#E879F9"] },
  { id: "treasure", name: t("Goldschatz"), stops: ["#FDE68A", "#F5B93B", "#DB8F2E"] },
];

/** Gespeicherten Verlauf lesen; `null`, wenn er nicht aus zwei oder drei gültigen Farben besteht. */
export function parseGradient(value: string | undefined | null): string[] | null {
  const stops = (value ?? "").split(",").map((s) => s.trim());
  return (stops.length === 2 || stops.length === 3) && stops.every(isHex) ? stops : null;
}

/** Der gerade eingeschaltete Verlauf oder null */
export function activeGradient(on: string, value: string): string[] | null {
  return on === "1" ? (parseGradient(value) ?? GRADIENTS[0]!.stops) : null;
}

export const gradientCss = (stops: readonly string[], angle = 90) => `linear-gradient(${angle}deg, ${stops.join(", ")})`;

/** Feste Farbe zum Verlauf (Linien, Symbole, kleine Schrift, Diagramme): die Mitte, außer sie ist zu dunkel. */
export function leadColor(stops: readonly string[]): string {
  const middle = stops[stops.length === 3 ? 1 : 0]!;
  if (contrast(middle, "#181818") >= 3) return middle;
  return [...stops].sort((a, b) => contrast(b, "#181818") - contrast(a, "#181818"))[0]!;
}

/** Schlechtester Kontrast eines Verlaufs gegen eine Farbe */
export const worstContrast = (stops: readonly string[], other: string) => Math.min(...stops.map((s) => contrast(s, other)));

/** Schriftfarbe, die auf allen Stellen des Verlaufs am besten lesbar ist */
export const onGradient = (stops: readonly string[]) =>
  worstContrast(stops, "#ffffff") >= worstContrast(stops, "#0b0b0b") ? "#ffffff" : "#0b0b0b";

export interface ThemeDef {
  id: string;
  name: string;
  description: string;
  vars: Record<string, string>;
}

export const THEMES: ThemeDef[] = [
  {
    id: "darkcore",
    name: "Dark Core",
    description: t("Das Original: tiefes Schwarz, dunkelgraue Flächen."),
    vars: {
      "--dc-bg-primary": "#090909",
      "--dc-bg-secondary": "#111111",
      "--dc-bg-card": "#181818",
      "--dc-bg-card-hover": "#1d1d1d",
      "--dc-bg-elevated": "#202020",
      "--dc-border": "#292929",
      "--dc-border-strong": "#3a3a3a",
      "--dc-chart-grid": "#262626",
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    description: t("Kühles, bläuliches Nachtschwarz."),
    vars: {
      "--dc-bg-primary": "#070a12",
      "--dc-bg-secondary": "#0c111c",
      "--dc-bg-card": "#121a28",
      "--dc-bg-card-hover": "#162030",
      "--dc-bg-elevated": "#1a2436",
      "--dc-border": "#222c3f",
      "--dc-border-strong": "#33405a",
      "--dc-chart-grid": "#1e2738",
    },
  },
  {
    id: "carbon",
    name: "Carbon",
    description: t("Etwas heller, neutrales Grau – weniger Kontrast."),
    vars: {
      "--dc-bg-primary": "#141414",
      "--dc-bg-secondary": "#1a1a1a",
      "--dc-bg-card": "#212121",
      "--dc-bg-card-hover": "#262626",
      "--dc-bg-elevated": "#2b2b2b",
      "--dc-border": "#333333",
      "--dc-border-strong": "#444444",
      "--dc-chart-grid": "#2e2e2e",
    },
  },
  {
    id: "oled",
    name: t("OLED Schwarz"),
    description: t("Reines Schwarz – ideal für OLED-Monitore."),
    vars: {
      "--dc-bg-primary": "#000000",
      "--dc-bg-secondary": "#050505",
      "--dc-bg-card": "#0d0d0d",
      "--dc-bg-card-hover": "#121212",
      "--dc-bg-elevated": "#171717",
      "--dc-border": "#1f1f1f",
      "--dc-border-strong": "#2e2e2e",
      "--dc-chart-grid": "#1a1a1a",
    },
  },
];

// ── Farb-Hilfen ──────────────────────────────────────────────

export const isHex = (s: string) => /^#[0-9a-fA-F]{6}$/.test(s);

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Mischt eine Farbe mit Weiß (t = 0…1) → hellere Hover-Farbe */
export function lighten(hex: string, item: number): string {
  return toHex(rgb(hex).map((v) => v + (255 - v) * item));
}

/** Mitte zwischen zwei Farben */
export function mix(x: string, y: string): string {
  const other = rgb(y);
  return toHex(rgb(x).map((v, i) => (v + other[i]!) / 2));
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Kontrastverhältnis nach WCAG (1–21) */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** Fläche abdunkeln (1 = unverändert) – ausgehend vom gewählten Design, damit OLED nie heller wird */
export const darken = (hex: string, factor: number) => toHex(rgb(hex).map((v) => v * factor));

/** Schriftfarbe auf einer Akzentfläche: Weiß, außer die Farbe ist zu hell. */
export function onAccent(hex: string): string {
  return contrast("#ffffff", hex) >= 3 ? "#ffffff" : "#0b0b0b";
}

// ── Anwenden ─────────────────────────────────────────────────

export interface ThemeSettings {
  accent: string;
  theme: string;
  motion: boolean;
  /** Farbverlauf statt einfarbigem Akzent (zwei oder drei Farben) */
  gradient?: readonly string[] | null;
  /** Saison-Modus: überlagert die Akzentfarbe nur in der Anzeige, die gespeicherte Farbe bleibt unberührt */
  season?: { id: string; colors: readonly [string, string, string]; shade?: number } | null;
}

export function applyTheme({ accent, theme, motion, gradient, season }: ThemeSettings) {
  const root = document.documentElement;
  // Ein Saison-Modus hat Vorrang vor dem eigenen Verlauf
  const stops = season ? null : gradient;
  const a = season?.colors[0] ?? (stops ? leadColor(stops) : isHex(accent) ? accent : ACCENTS[0]!.hex);
  const item = THEMES.find((x) => x.id === theme) ?? THEMES[0]!;

  for (const [k, v] of Object.entries(item.vars)) {
    root.style.setProperty(k, season?.shade && k.startsWith("--dc-bg-") ? darken(v, season.shade) : v);
  }
  root.style.setProperty("--dc-accent", a);
  root.style.setProperty("--dc-accent-hover", lighten(a, 0.15));
  root.style.setProperty("--dc-accent-soft", rgba(a, 0.12));
  root.style.setProperty("--dc-accent-glow", rgba(a, 0.35));
  root.style.setProperty("--dc-on-accent", stops ? onGradient(stops) : onAccent(a));
  if (stops) {
    root.dataset.gradient = "";
    root.style.setProperty("--dc-accent-fill", gradientCss(stops));
    root.style.setProperty("--dc-accent-fill-hover", gradientCss(stops.map((s) => lighten(s, 0.2))));
  } else {
    delete root.dataset.gradient;
    root.style.removeProperty("--dc-accent-fill");
    root.style.removeProperty("--dc-accent-fill-hover");
  }
  // Ringe im Logo (SVG kann keinen CSS-Verlauf)
  [0, 1, 2].forEach((i) => {
    if (stops) root.style.setProperty(`--dc-grad-${i + 1}`, stops[i] ?? stops[stops.length - 1]!);
    else root.style.removeProperty(`--dc-grad-${i + 1}`);
  });
  if (season) root.dataset.season = season.id;
  else delete root.dataset.season;
  [0, 1, 2].forEach((i) => {
    if (season) root.style.setProperty(`--dc-season-${i + 1}`, season.colors[i]!);
    else root.style.removeProperty(`--dc-season-${i + 1}`);
  });
  root.classList.toggle("dc-reduce-motion", !motion);
}
