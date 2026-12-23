// Dashboard-Aussehen: Kopfbereich (Begrüßung, Uhr, Datum) und Hintergrundbild. Ohne Oberfläche, testbar.
import type { Settings } from "../../lib/types";
import { t } from "../../lib/i18n";

export const LOOK_KEYS = {
  hero: "dash.hero",
  greeting: "dash.greeting",
  greetingText: "dash.greeting.text",
  clock: "dash.clock",
  seconds: "dash.clock.seconds",
  date: "dash.date",
  bg: "dash.bg",
  bgDim: "dash.bg.dim",
  bgBlur: "dash.bg.blur",
  bgEverywhere: "dash.bg.everywhere",
} as const;

/** Mitgelieferte Hintergrundbilder, die man sich freischaltet (Bilder in wallpapers.ts) */
export type WallpaperId = "christmas";

export type GreetingMode = "auto" | "custom" | "off";
export type Background = { kind: "none" } | { kind: "game"; gameId: number } | { kind: "file"; file: string } | { kind: "special"; id: WallpaperId };

export interface DashboardLook {
  showHero: boolean;
  greeting: GreetingMode;
  greetingText: string;
  clock24: boolean;
  seconds: boolean;
  showDate: boolean;
  background: Background;
  /** Abdunkeln 0–90 % */
  dim: number;
  /** Unschärfe 0–20 px */
  blur: number;
  /** Hintergrund in allen Bereichen (nicht nur auf dem Dashboard) */
  everywhere: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: string | undefined, def: number, lo: number, hi: number) => {
  const n = Number(v);
  return v === undefined || v === "" || !Number.isFinite(n) ? def : clamp(Math.round(n), lo, hi);
};

export function parseBackground(v: string | undefined): Background {
  const [kind, ...rest] = (v ?? "").split(":");
  const arg = rest.join(":");
  if (kind === "game" && Number.isInteger(Number(arg)) && Number(arg) > 0) return { kind: "game", gameId: Number(arg) };
  // Nur ein einfacher Dateiname aus dem Cover-Ordner – nie ein Pfad
  if (kind === "file" && arg && !/[\\/:]/.test(arg)) return { kind: "file", file: arg };
  if (kind === "special" && arg === "christmas") return { kind: "special", id: arg };
  return { kind: "none" };
}

export function readLook(values: Settings): DashboardLook {
  const g = values[LOOK_KEYS.greeting];
  return {
    showHero: values[LOOK_KEYS.hero] !== "0",
    greeting: g === "custom" || g === "off" ? g : "auto",
    greetingText: (values[LOOK_KEYS.greetingText] ?? "").slice(0, 60),
    clock24: values[LOOK_KEYS.clock] !== "12",
    seconds: values[LOOK_KEYS.seconds] !== "0",
    showDate: values[LOOK_KEYS.date] !== "0",
    background: parseBackground(values[LOOK_KEYS.bg]),
    dim: num(values[LOOK_KEYS.bgDim], 55, 0, 90),
    blur: num(values[LOOK_KEYS.bgBlur], 0, 0, 20),
    everywhere: values[LOOK_KEYS.bgEverywhere] !== "0",
  };
}

export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 11) return t("Guten Morgen");
  if (hour >= 11 && hour < 17) return t("Guten Tag");
  if (hour >= 17 && hour < 22) return t("Guten Abend");
  return t("Gute Nacht");
}
