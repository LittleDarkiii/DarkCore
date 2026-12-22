// Quiz-Runde: Fragen auswählen, Antworten mischen, Ergebnis bewerten. Ohne React, testbar.
export const ROUND = 10;
export const TIME_LIMIT_SECS = 15;

export interface Question {
  id: string;
  /** Fragetyp: in persönlichen Quiz kommen die Typen möglichst abwechselnd */
  kind: string;
  text: string;
  right: string;
  wrong: string[];
  /** Kurze Erklärung nach der Antwort */
  why: string;
  /** Album-Cover, das unscharf gezeigt wird */
  art?: string;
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

/** Runde aus dem Katalog: neue Fragen zuerst, danach die am längsten zurückliegenden. */
export function bankRound(questions: Question[], seen: Record<string, string>, rng: Rng = Math.random): Prepared[] {
  const order = shuffle(questions, rng).sort((a, b) => (seen[a.id] ?? "").localeCompare(seen[b.id] ?? ""));
  return shuffle(order.slice(0, ROUND), rng).map((q) => prepare(q, rng));
}

/** Runde aus persönlichen Fragen: Typen reihum, damit nicht zehnmal dieselbe Art kommt. */
export function mixedRound(questions: Question[], rng: Rng = Math.random): Prepared[] {
  const byKind = new Map<string, Question[]>();
  for (const q of shuffle(questions, rng)) byKind.set(q.kind, [...(byKind.get(q.kind) ?? []), q]);
  const out: Question[] = [];
  while (out.length < ROUND && [...byKind.values()].some((l) => l.length)) {
    for (const list of byKind.values()) {
      const q = list.pop();
      if (q && out.length < ROUND) out.push(q);
    }
  }
  return shuffle(out, rng).map((q) => prepare(q, rng));
}
