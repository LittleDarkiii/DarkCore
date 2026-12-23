// Quiz-Runde: Fragen auswählen, Antworten mischen, Ergebnis bewerten. Ohne React, testbar.
import type { AchievementCategory, AchievementTier } from "../../lib/types";

export const ROUND = 10;
export const TIME_LIMIT_SECS = 15;

/** Bild: eigenes Motiv (pictures.ts), Datei aus dem Cover-Ordner oder Erfolgs-Badge */
export type Pic =
  | { kind: "motif"; spec: string }
  | { kind: "file"; file: string; shape?: "tall" | "round" }
  | { kind: "badge"; id: string; category: AchievementCategory; tier: AchievementTier };

export interface Question {
  id: string;
  /** Fragetyp: in persönlichen Quiz kommen die Typen möglichst abwechselnd */
  kind: string;
  text: string;
  right: string;
  wrong: string[];
  /** Kurze Erklärung nach der Antwort */
  why: string;
  /** Bild zur Frage */
  pic?: Pic;
  /** Bild würde die Antwort verraten: unscharf, bis geantwortet wurde */
  hidePic?: boolean;
  /** Bilder zu den Antworten (Antworttext → Bild) */
  answerPics?: Record<string, Pic>;
}

export interface Prepared extends Question {
  answers: string[];
}

export type Rng = () => number;

export function shuffle<T>(list: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const prepare = (q: Question, rng: Rng): Prepared => ({ ...q, answers: shuffle([q.right, ...q.wrong], rng) });

/**
 * Reihenfolge für die nächste Runde: neue Fragen zuerst, dann die ältere Hälfte der gesehenen, dann der Rest.
 * Jeder Teil ist gemischt, sonst kämen nach einem Durchgang immer wieder dieselben Zehnergruppen zusammen.
 */
export function rotate(questions: Question[], seen: Record<string, string>, rng: Rng = Math.random): Question[] {
  const mixed = shuffle(questions, rng);
  const old = mixed.filter((q) => seen[q.id]).sort((a, b) => seen[a.id]!.localeCompare(seen[b.id]!));
  const half = Math.ceil(old.length / 2);
  return [...mixed.filter((q) => !seen[q.id]), ...shuffle(old.slice(0, half), rng), ...shuffle(old.slice(half), rng)];
}

/** Höchstens so viele Fragen derselben Art je Runde (z. B. „Aus welchem Land kommt …?“) */
export const MAX_SAME_KIND = 3;

/** Runde aus dem Katalog */
export function bankRound(questions: Question[], seen: Record<string, string>, rng: Rng = Math.random): Prepared[] {
  const order = rotate(questions, seen, rng);
  const used = new Map<string, number>();
  const picked = order.filter((q) => {
    const n = (used.get(q.kind) ?? 0) + 1;
    used.set(q.kind, n);
    return n <= MAX_SAME_KIND;
  });
  const rest = order.filter((q) => !picked.includes(q));
  return shuffle([...picked, ...rest].slice(0, ROUND), rng).map((q) => prepare(q, rng));
}

/** Runde aus persönlichen Fragen: Typen reihum, damit nicht zehnmal dieselbe Art kommt. */
export function mixedRound(questions: Question[], seen: Record<string, string> = {}, rng: Rng = Math.random): Prepared[] {
  const byKind = new Map<string, Question[]>();
  for (const q of rotate(questions, seen, rng)) byKind.set(q.kind, [...(byKind.get(q.kind) ?? []), q]);
  const out: Question[] = [];
  // Arten mischen, damit bei mehr als zehn Arten nicht immer dieselben fehlen
  const kinds = shuffle([...byKind.values()], rng);
  while (out.length < ROUND && kinds.some((l) => l.length)) {
    for (const list of kinds) {
      const q = list.shift();
      if (q && out.length < ROUND) out.push(q);
    }
  }
  return shuffle(out, rng).map((q) => prepare(q, rng));
}
