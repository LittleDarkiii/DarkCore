// Fragenkatalog der Spiele-Quiz. Alle Fragen sind selbst geschrieben und liegen in der App (kein Internet nötig).
// Neue Fragen: Zeile in questions/*.ts ergänzen. Kennungen nie ändern, sie stehen in der Datenbank (zuletzt gestellt).
import { LANG, type Lang } from "../../lib/i18n";
import type { Question } from "./engine";
import { FORTNITE } from "./questions/fortnite";
import { GAMING } from "./questions/gaming";
import { MINECRAFT } from "./questions/minecraft";
import { VALORANT } from "./questions/valorant";

/** Kennung, Frage DE, Frage EN, richtige Antwort, drei falsche, Erklärung DE, Erklärung EN */
export type Row = [
  id: string,
  de: string,
  en: string,
  right: string,
  wrong1: string,
  wrong2: string,
  wrong3: string,
  whyDe: string,
  whyEn: string,
];

export type GameQuizId = "minecraft" | "valorant" | "fortnite" | "gaming";

export const BANK: Record<GameQuizId, Row[]> = { minecraft: MINECRAFT, valorant: VALORANT, fortnite: FORTNITE, gaming: GAMING };

const pick = (text: string, lang: Lang) => {
  const [de, en] = text.split("|");
  return lang === "en" ? (en ?? de!) : de!;
};

export function questionsOf(quiz: GameQuizId, lang: Lang = LANG): Question[] {
  return BANK[quiz].map(([id, de, en, right, w1, w2, w3, whyDe, whyEn]) => ({
    id: `${quiz}:${id}`,
    kind: id,
    text: lang === "en" ? en : de,
    right: pick(right, lang),
    wrong: [w1, w2, w3].map((w) => pick(w, lang)),
    why: lang === "en" ? whyEn : whyDe,
  }));
}
