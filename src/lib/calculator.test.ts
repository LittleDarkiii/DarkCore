import { describe, expect, it } from "vitest";
import { CalcError, evaluate, formatResult } from "./calculator";

describe("Taschenrechner", () => {
  it("rechnet Punkt vor Strich", () => {
    expect(evaluate("2 + 3 × 4")).toBe(14);
    expect(evaluate("2 + 3 * (4 - 1)")).toBe(11);
    expect(evaluate("10 ÷ 4")).toBe(2.5);
  });

  it("versteht Dezimalkomma und -punkt", () => {
    expect(evaluate("1,5 + 2.5")).toBe(4);
    expect(evaluate("0,1 + 0,2")).toBe(0.3);
  });

  it("kann Vorzeichen und Klammern", () => {
    expect(evaluate("-3 + 5")).toBe(2);
    expect(evaluate("-(2 + 3) × 2")).toBe(-10);
    expect(evaluate("2 × -3")).toBe(-6);
  });

  it("rechnet Prozent wie ein Alltagsrechner", () => {
    expect(evaluate("200 × 15%")).toBe(30);
    expect(evaluate("50%")).toBe(0.5);
    expect(evaluate("200 + 10%")).toBe(220);
    expect(evaluate("200 - 25%")).toBe(150);
  });

  it("meldet Fehler verständlich statt abzustürzen", () => {
    expect(() => evaluate("5 / 0")).toThrow(CalcError);
    expect(() => evaluate("(2 + 3")).toThrow(CalcError);
    expect(() => evaluate("2 +")).toThrow(CalcError);
    expect(() => evaluate("alert(1)")).toThrow(CalcError);
    expect(() => evaluate("")).toThrow(CalcError);
    expect(() => evaluate("1.2.3")).toThrow(CalcError);
  });

  it("formatiert deutsch", () => {
    expect(formatResult(1234.5)).toBe("1.234,5");
  });

  it("gibt das Ergebnis ohne Tausendertrennzeichen zum Weiterrechnen zurück", () => {
    const again = formatResult(evaluate("1000 × 2,5"), false);
    expect(again).toBe("2500");
    expect(evaluate(`${formatResult(1234.5, false)} + 1`)).toBe(1235.5);
  });
});
