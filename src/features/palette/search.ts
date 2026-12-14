// Command Palette: Suche über Bereiche, Spiele, Projekte, Schnellzugriffe und Aktionen.
// Reine Funktionen (ohne React) – so lassen sie sich testen.

export type PaletteGroup = "actions" | "pages" | "games" | "projects" | "shortcuts" | "command";

export interface PaletteItem {
  id: string;
  group: PaletteGroup;
  label: string;
  /** Kleiner Zusatztext rechts (z. B. „Profil öffnen“) */
  hint?: string;
  /** Weitere Suchbegriffe (z. B. englische Namen, Kategorien) */
  keywords?: string[];
  run: () => void;
  /** Zweite Aktion mit Strg+Enter (z. B. Spiel starten) */
  alt?: { label: string; run: () => void };
}

export const GROUP_ORDER: PaletteGroup[] = ["actions", "pages", "games", "projects", "shortcuts", "command"];

/** Kleinbuchstaben, ohne Akzente (ä → a), damit „uberblick“ auch „Überblick“ findet. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

/** Stehen alle Zeichen der Suche in dieser Reihenfolge im Text? („mgm“ → „My Games“) */
function isSubsequence(query: string, text: string): boolean {
  let i = 0;
  for (const ch of text) if (ch === query[i]) i++;
  return i === query.length;
}

/** Wie gut passt der Eintrag zur Suche? 0 = gar nicht. */
export function score(item: Pick<PaletteItem, "label" | "keywords">, query: string): number {
  const q = normalize(query);
  if (!q) return 1;
  const label = normalize(item.label);
  if (label === q) return 100;
  if (label.startsWith(q)) return 80;
  if (label.split(/[\s\-_:./]+/).some((w) => w.startsWith(q))) return 60;
  if (label.includes(q)) return 40;
  const keywords = (item.keywords ?? []).map(normalize);
  if (keywords.some((k) => k.startsWith(q))) return 30;
  if (keywords.some((k) => k.includes(q))) return 20;
  // Mehrere Wörter: jedes muss irgendwo vorkommen
  const words = q.split(/\s+/).filter(Boolean);
  const haystack = [label, ...keywords].join(" ");
  if (words.length > 1 && words.every((w) => haystack.includes(w))) return 15;
  if (q.length >= 2 && isSubsequence(q.replace(/\s+/g, ""), label.replace(/\s+/g, ""))) return 5;
  return 0;
}

/**
 * Treffer sortieren: ohne Suche nach Gruppen (je Gruppe höchstens `perGroup`),
 * mit Suche nach Treffergüte (bei Gleichstand nach Gruppe, dann alphabetisch).
 */
export function search(items: PaletteItem[], query: string, { perGroup = 6, limit = 50 } = {}): PaletteItem[] {
  const groupIndex = (g: PaletteGroup) => GROUP_ORDER.indexOf(g);
  if (!normalize(query)) {
    const out: PaletteItem[] = [];
    for (const g of GROUP_ORDER) out.push(...items.filter((i) => i.group === g).slice(0, perGroup));
    return out.slice(0, limit);
  }
  return items
    .map((item) => ({ item, s: score(item, query) }))
    .filter((x) => x.s > 0)
    .sort(
      (a, b) =>
        b.s - a.s || groupIndex(a.item.group) - groupIndex(b.item.group) || a.item.label.localeCompare(b.item.label),
    )
    .slice(0, limit)
    .map((x) => x.item);
}
