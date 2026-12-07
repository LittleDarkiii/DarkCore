// Sprachen der Oberfläche. Deutsch ist die Grundsprache: Der deutsche Text im Code ist zugleich der Schlüssel,
// die anderen Sprachen übersetzen ihn (src/locales/<sprache>.json). Fehlt eine Übersetzung, bleibt der deutsche Text.
// Die Sprache steht beim Start fest (aus localStorage bzw. der Windows-Sprache). Ein Wechsel lädt die Oberfläche neu,
// damit auch Texte und Datumsformate in Modul-Konstanten in der neuen Sprache entstehen.
import { createElement, Fragment, type ReactNode } from "react";
import en from "../locales/en.json";

export type Lang = "de" | "en";

/** Einstellung in der Datenbank (auch für das Backend: Tray-Menü, Mitteilungen) */
export const LANGUAGE_SETTING = "ui.language";
/** Spiegel in localStorage – die Sprache muss feststehen, bevor die Einstellungen geladen sind */
export const LANGUAGE_STORAGE = "dc.language";

/** Auswahl in den Einstellungen. „system“ = Windows-Sprache. */
export const LANGUAGE_CHOICES: { id: "system" | Lang; label: string }[] = [
  { id: "system", label: "Windows-Sprache" },
  { id: "de", label: "Deutsch" },
  { id: "en", label: "English" },
];

/** Name jeder Sprache in ihr selbst */
export const LANGUAGE_NAMES: Record<Lang, string> = { de: "Deutsch", en: "English" };

const DICTS: Record<Lang, Record<string, string> | null> = { de: null, en };

/** Sprache aus der Auswahl und der Systemsprache (z. B. „en-US“). Unbekannte Sprachen → Englisch, Deutsch bleibt Deutsch. */
export function resolveLanguage(choice: string | null | undefined, systemLanguage: string | undefined): Lang {
  if (choice === "de" || choice === "en") return choice;
  const sys = (systemLanguage ?? "de").toLowerCase();
  return sys.startsWith("de") ? "de" : "en";
}

function detect(): Lang {
  // Tests prüfen die deutschen Texte
  if (import.meta.env?.MODE === "test" || typeof window === "undefined") return "de";
  let choice: string | null = null;
  try {
    choice = window.localStorage.getItem(LANGUAGE_STORAGE);
  } catch {
    // localStorage gesperrt → Systemsprache
  }
  return resolveLanguage(choice, navigator.language);
}

/** Aktive Sprache der Oberfläche */
export const LANG: Lang = detect();

/** Gebietsschema für Datum, Zeit und Zahlen. Englisch folgt einer englischen Windows-Sprache (en-US, en-GB …), sonst en-GB (Tag zuerst, 24 Stunden – wie in Europa gewohnt). */
export const LOCALE: string =
  LANG === "de"
    ? "de-DE"
    : typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("en")
      ? navigator.language
      : "en-GB";

if (typeof document !== "undefined") document.documentElement.lang = LANG;

/** Platzhalter `{name}` füllen */
export function fill(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Übersetzung in einer bestimmten Sprache (für Tests und die Sprachauswahl) */
export function translate(lang: Lang, text: string, vars?: Record<string, string | number>): string {
  return fill(DICTS[lang]?.[text] ?? text, vars);
}

/** Text in der aktiven Sprache. Der deutsche Text ist der Schlüssel: `t("Heute gehört: {time}", { time })`. */
export function t(text: string, vars?: Record<string, string | number>): string {
  return translate(LANG, text, vars);
}

/** Einzahl/Mehrzahl: `tp(n, "{n} Spiel", "{n} Spiele")` – `{n}` wird mit der Zahl gefüllt. */
export function tp(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  return t(n === 1 ? one : other, { n: n.toLocaleString(LOCALE), ...vars });
}

/** Für das Backend (Mitteilungen, Fehlermeldungen): die tatsächlich aktive Sprache */
export const RESOLVED_SETTING = "ui.language.resolved";

/** Sprachwahl in localStorage merken (die Datenbank speichert die Einstellungsseite). */
export function rememberLanguage(choice: string): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE, choice);
  } catch {
    // ohne localStorage gilt beim nächsten Start die Windows-Sprache
  }
}

// ── Sätze mit Hervorhebungen ────────────────────────────────
const INLINE_TAGS = new Set(["b", "strong", "i", "em", "code", "kbd", "small", "u"]);

/** Wie `t`, aber für Sätze mit einfachen Hervorhebungen: `tj("Klicke auf <b>{name}</b>.", { name })`.
 *  Erlaubt sind <b>, <strong>, <i>, <em>, <code>, <kbd>, <small>, <u> und <br/>. Platzhalter dürfen auch Elemente sein. */
export function tj(text: string, vars?: Record<string, ReactNode>): ReactNode {
  const translated = DICTS[LANG]?.[text] ?? text;
  const parts: ReactNode[] = [];
  const stack: { tag: string; children: ReactNode[] }[] = [{ tag: "", children: parts }];
  const re = /<(\/?)([a-z]+)\s*(\/?)>|\{(\w+)\}/g;
  let last = 0;
  let key = 0;
  const push = (n: ReactNode) => stack[stack.length - 1]!.children.push(n);
  for (let m = re.exec(translated); m; m = re.exec(translated)) {
    if (m.index > last) push(translated.slice(last, m.index));
    last = re.lastIndex;
    const [, close, tag, self, name] = m;
    if (name !== undefined) {
      push(vars && name in vars ? createElement(Fragment, { key: key++ }, vars[name]) : m[0]);
    } else if (tag === "br") {
      push(createElement("br", { key: key++ }));
    } else if (!INLINE_TAGS.has(tag!) || self) {
      push(m[0]);
    } else if (!close) {
      stack.push({ tag: tag!, children: [] });
    } else if (stack.length > 1 && stack[stack.length - 1]!.tag === tag) {
      const done = stack.pop()!;
      push(createElement(done.tag, { key: key++ }, ...done.children));
    } else {
      push(m[0]);
    }
  }
  if (last < translated.length) push(translated.slice(last));
  // nicht geschlossene Tags als Text anhängen
  while (stack.length > 1) {
    const open = stack.pop()!;
    push(`<${open.tag}>`);
    open.children.forEach(push);
  }
  return createElement(Fragment, null, ...parts);
}
