// Rangsystem: reine Hilfsfunktionen (ohne React, testbar). Gerechnet wird im Backend (src-tauri/src/ranks.rs).
import type { CoreDna, RankState } from "../../lib/types";

export const RANKS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "DIAMOND", "ASCENDANT", "IMMORTAL", "CORE"] as const;
export type RankName = (typeof RANKS)[number];

/** Stufe von CORE; darunter 8 Ränge mit je 3 Divisionen */
export const CORE_STEP = 24;
export const IMMORTAL_STEP = 21;

/** [hell, mittel, dunkel] – eigene Farben, auch für das Bild zum Teilen */
export const RANK_COLORS: Record<RankName, [string, string, string]> = {
  IRON: ["#a3a7af", "#62666e", "#26282c"],
  BRONZE: ["#e8a06a", "#9c5a2f", "#3b1f0f"],
  SILVER: ["#f1f6fb", "#9aa9b9", "#353f4a"],
  GOLD: ["#ffe08a", "#d29a24", "#4d3406"],
  PLATINUM: ["#a6f5ee", "#2fa39d", "#0b3a3c"],
  DIAMOND: ["#cdd4ff", "#6673f0", "#1c1f66"],
  ASCENDANT: ["#b4ffc9", "#2dbd6c", "#07391f"],
  IMMORTAL: ["#ff9db5", "#d61f55", "#3d0418"],
  CORE: ["#fff4d6", "#ff5a3c", "#3a0606"],
};

export const rankOf = (step: number): RankName => RANKS[Math.min(8, Math.floor(Math.max(0, step) / 3))]!;
/** 1 bis 3, bei CORE null */
export const divisionOf = (step: number): number | null => (step >= CORE_STEP ? null : (step % 3) + 1);
export const rankLabel = (step: number) => {
  const d = divisionOf(step);
  return d ? `${rankOf(step)} ${d}` : "CORE";
};

export interface RankProgress {
  /** Nächste Stufe, null bei CORE */
  next: number | null;
  /** Punkte bis dahin */
  missing: number;
  percent: number;
}

export function rankProgress(s: Pick<RankState, "rp" | "step" | "steps">): RankProgress {
  if (s.step >= CORE_STEP) return { next: null, missing: 0, percent: 100 };
  const from = s.steps[s.step] ?? 0;
  const to = s.steps[s.step + 1] ?? from;
  const percent = to > from ? ((s.rp - from) / (to - from)) * 100 : 0;
  return { next: s.step + 1, missing: Math.max(0, to - s.rp), percent: Math.min(100, Math.max(0, percent)) };
}

/** Vorschau eines Rangs – wirkt nur in der Demo und schreibt nie ins Punktebuch */
export const RANK_PREVIEW_SETTING = "rank.preview";

/** Rang, den die Oberfläche zeigt: in der Demo gegebenenfalls die gewählte Vorschau. */
export function shownRank(real: RankState | null, preview: string | undefined, demo: boolean): (RankState & { preview: boolean }) | null {
  if (!real) return null;
  const step = demo && preview ? Number(preview) : NaN;
  if (!Number.isInteger(step) || step < 0 || step > CORE_STEP) return { ...real, preview: false };
  const from = real.steps[step]!;
  const to = real.steps[step + 1];
  const rp = to ? from + Math.round((to - from) * 0.4) : from + 120;
  return { ...real, rp, step, promotion: null, history: [], preview: true };
}

// ── Der persönliche Kern ─────────────────────────────────────

/** Was der Shader braucht, aus der eigenen Spielgeschichte (alles 0 bis 1 bzw. kleine Anzahlen) */
export interface CoreShape {
  /** 24 Flammen, die längste = 1 */
  flares: number[];
  /** Bis zu 5 Ringe: Anteil des Spiels an der Zeit der gezeigten Spiele */
  rings: number[];
  /** Kreisende Funken: durchgespielte Spiele, höchstens 12 */
  sparks: number;
  /** Pulsschläge je Sekunde, aus der längsten Serie */
  pulse: number;
  /** Farbton der Flammenspitzen (0–1), aus der Lieblings-Uhrzeit */
  hue: number;
  peakHour: number;
}

export const MAX_SPARKS = 12;

export function coreShape(dna: CoreDna | null): CoreShape {
  const hours = dna?.hours.length === 24 ? dna.hours : new Array<number>(24).fill(0);
  const max = Math.max(...hours);
  const total = dna?.games.reduce((sum, g) => sum + g.secs, 0) ?? 0;
  const peakHour = max > 0 ? hours.indexOf(max) : 20;
  return {
    // Wurzel: auch selten bespielte Stunden bleiben als kleine Flamme sichtbar
    flares: hours.map((h) => (max > 0 ? Math.sqrt(h / max) : 0.35)),
    rings: total > 0 ? dna!.games.slice(0, 5).map((g) => g.secs / total) : [0.4, 0.3, 0.2],
    sparks: Math.min(MAX_SPARKS, dna?.completed ?? 0),
    pulse: 0.35 + Math.min(1, (dna?.longestStreak ?? 0) / 60) * 0.45,
    // Mittag = Gold, Abend = Magenta, Nacht = Violett, Morgen = Türkis
    hue: [0.76, 0.5, 0.12, 0.9][Math.floor(((peakHour + 1) % 24) / 6)]!,
    peakHour,
  };
}
