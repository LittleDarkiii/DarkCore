// Sicherer Taschenrechner: wertet Rechenausdrücke aus, OHNE JavaScript-Code auszuführen (kein eval).
// Unterstützt: + − × ÷ (auch * /), Prozent (%), Klammern, Dezimalkomma oder -punkt, Vorzeichen.
// Beispiel: "2 + 3 × (4 − 1)" → 11,  "200 × 15%" → 30

import { LOCALE, t } from "./i18n";

export class CalcError extends Error {}

type Token = { t: "num"; v: number } | { t: "op"; v: string } | { t: "(" } | { t: ")" };

function tokenize(input: string): Token[] {
  const s = input.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
  const tokens: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (/[0-9.,]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.,]/.test(s[j]!)) j++;
      const raw = s.slice(i, j).replace(",", ".");
      if ((raw.match(/\./g) ?? []).length > 1 || raw === ".") throw new CalcError(t("Ungültige Zahl"));
      tokens.push({ t: "num", v: Number(raw) });
      i = j;
    } else if ("+-*/%".includes(c)) {
      tokens.push({ t: "op", v: c });
      i++;
    } else if (c === "(") {
      tokens.push({ t: "(" });
      i++;
    } else if (c === ")") {
      tokens.push({ t: ")" });
      i++;
    } else {
      throw new CalcError(t("Unbekanntes Zeichen „{c}“", { c }));
    }
  }
  return tokens;
}

/** Rekursiver Parser: Ausdruck → Summe von Produkten → Faktoren (mit Prozent und Vorzeichen). */
export function evaluate(input: string): number {
  const tokens = tokenize(input);
  if (!tokens.length) throw new CalcError(t("Leere Eingabe"));
  let pos = 0;
  const peek = () => tokens[pos];

  function expr(): number {
    let left = term();
    for (;;) {
      const tk = peek();
      if (tk?.t !== "op" || (tk.v !== "+" && tk.v !== "-")) return left;
      pos++;
      const rightStart = pos;
      let right = term();
      // „200 + 10%“ → 10 % VON 200 (wie bei Alltagsrechnern). Der Faktor hat „10%“ schon zu 0,1 gemacht.
      const bareNumber = tokens[rightStart]?.t === "num";
      const thenPercent = tokens[rightStart + 1]?.t === "op" && (tokens[rightStart + 1] as { v: string }).v === "%";
      if (bareNumber && thenPercent && pos === rightStart + 2) {
        right = left * right;
      }
      left = tk.v === "+" ? left + right : left - right;
    }
  }

  function term(): number {
    let left = factor();
    for (;;) {
      const tk = peek();
      if (tk?.t !== "op" || (tk.v !== "*" && tk.v !== "/")) return left;
      pos++;
      const right = factor();
      if (tk.v === "/" && right === 0) throw new CalcError(t("Division durch 0"));
      left = tk.v === "*" ? left * right : left / right;
    }
  }

  function factor(): number {
    const tk = peek();
    if (!tk) throw new CalcError(t("Ausdruck unvollständig"));
    let value: number;
    if (tk.t === "op" && (tk.v === "-" || tk.v === "+")) {
      pos++;
      value = tk.v === "-" ? -factor() : factor();
      return value;
    }
    if (tk.t === "num") {
      pos++;
      value = tk.v;
    } else if (tk.t === "(") {
      pos++;
      value = expr();
      if (peek()?.t !== ")") throw new CalcError(t("Klammer nicht geschlossen"));
      pos++;
    } else {
      throw new CalcError(t("Ausdruck unvollständig"));
    }
    // Prozent: „15%“ → 0,15 (bei + / − wird es oben auf den linken Wert bezogen)
    while (peek()?.t === "op" && (peek() as { v: string }).v === "%") {
      pos++;
      value = value / 100;
    }
    return value;
  }

  const result = expr();
  if (pos < tokens.length) throw new CalcError(t("Unerwartetes Zeichen"));
  if (!Number.isFinite(result)) throw new CalcError(t("Ergebnis zu groß"));
  // Rundungsfehler wie 0.1 + 0.2 = 0.30000000000000004 glätten
  return Math.round(result * 1e10) / 1e10;
}

export function formatResult(n: number, grouping = true): string {
  return n.toLocaleString(LOCALE, { maximumFractionDigits: 10, useGrouping: grouping });
}

/** Dezimalzeichen der aktiven Sprache („,“ oder „.“) – für die Taste im Rechner */
export const DECIMAL = (1.5).toLocaleString(LOCALE).charAt(1);
