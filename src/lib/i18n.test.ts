import { describe, expect, it } from "vitest";
import en from "../locales/en.json";
import { fill, resolveLanguage, translate, tj } from "./i18n";

const SOURCES = import.meta.glob(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}", "!./i18n.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** Alle Texte aus t("…"), tj("…") und tp(n, "…", "…") im Quellcode */
function sourceKeys(): Set<string> {
  const keys = new Set<string>();
  const T_RE = /(?<![\w.])(?:t|tj)\(\s*"((?:[^"\\]|\\.)*)"/g;
  const TP_RE = /(?<![\w.])tp\([^,]+,\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"/g;
  for (const src of Object.values(SOURCES)) {
    for (const m of src.matchAll(T_RE)) keys.add(JSON.parse(`"${m[1]}"`));
    for (const m of src.matchAll(TP_RE)) {
      keys.add(JSON.parse(`"${m[1]}"`));
      keys.add(JSON.parse(`"${m[2]}"`));
    }
  }
  return keys;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (s: string) => [...s.matchAll(/<\/?[a-z]+\s*\/?>/g)].map((m) => m[0].replace(/\s/g, "")).sort();

describe("Übersetzungen", () => {
  const keys = sourceKeys();
  const dict = en as Record<string, string>;

  it("hat für jeden Text der Oberfläche eine englische Übersetzung", () => {
    const missing = [...keys].filter((k) => !(k in dict));
    expect(missing).toEqual([]);
  });

  it("enthält keine verwaisten Übersetzungen", () => {
    const unused = Object.keys(dict).filter((k) => !keys.has(k));
    expect(unused).toEqual([]);
  });

  it("behält Platzhalter und Hervorhebungen bei", () => {
    const broken = Object.entries(dict).filter(
      ([de, tr]) => !tr.trim() || placeholders(de).join() !== placeholders(tr).join() || tags(de).join() !== tags(tr).join(),
    );
    expect(broken).toEqual([]);
  });

  it("wählt die Sprache aus Einstellung und Windows-Sprache", () => {
    expect(resolveLanguage("system", "de-AT")).toBe("de");
    expect(resolveLanguage("system", "en-GB")).toBe("en");
    expect(resolveLanguage(null, "fr-FR")).toBe("en");
    expect(resolveLanguage("de", "en-US")).toBe("de");
    expect(resolveLanguage("en", "de-DE")).toBe("en");
  });

  it("füllt Platzhalter und fällt auf Deutsch zurück", () => {
    expect(fill("{n} von {total}", { n: 2, total: 5 })).toBe("2 von 5");
    expect(fill("{offen}", {})).toBe("{offen}");
    expect(translate("en", "Gibt es nicht im Wörterbuch")).toBe("Gibt es nicht im Wörterbuch");
    expect(translate("de", "Spiel hinzufügen")).toBe("Spiel hinzufügen");
    expect(translate("en", "Spiel hinzufügen")).toBe("Add game");
  });

  it("baut Sätze mit Hervorhebungen als Elemente", () => {
    const node = tj("Klicke auf <b>{name}</b>.<br/>Fertig", { name: "Start" }) as { props: { children: unknown[] } };
    const kids = node.props.children as { type?: string; props?: { children?: unknown } }[];
    expect(kids[0]).toBe("Klicke auf ");
    expect(kids[1]!.type).toBe("b");
    expect(kids[2]).toBe(".");
    expect(kids[3]!.type).toBe("br");
    expect(kids[4]).toBe("Fertig");
    // kaputte Auszeichnung bleibt als Text sichtbar statt zu verschwinden
    const open = tj("a <b>b") as { props: { children: unknown[] } };
    expect(open.props.children).toEqual(["a ", "<b>", "b"]);
  });
});
