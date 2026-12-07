import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown, taskCount, toggleTask } from "./markdown";

describe("Markdown für Projektnotizen", () => {
  it("erkennt Überschriften, Absätze, Trennlinien und Codeblöcke", () => {
    const b = parseMarkdown("# Titel\n## Unter\n#### tief\nZeile 1\nZeile 2\n\n---\n```\n<b>code</b>\n```");
    expect(b.map((x) => x.type)).toEqual(["h", "h", "h", "p", "hr", "code"]);
    expect(b[0]).toMatchObject({ level: 1 });
    expect(b[2]).toMatchObject({ level: 3 });
    expect(b[3]).toEqual({ type: "p", content: [{ t: "text", v: "Zeile 1\nZeile 2" }] });
    expect(b[5]).toEqual({ type: "code", text: "<b>code</b>" });
  });

  it("liest fett, kursiv, Code und Links", () => {
    expect(parseInline("**fett** und *kursiv*, `x = 1` [Seite](https://nexusmods.com) https://a.de/b.")).toEqual([
      { t: "b", c: [{ t: "text", v: "fett" }] },
      { t: "text", v: " und " },
      { t: "i", c: [{ t: "text", v: "kursiv" }] },
      { t: "text", v: ", " },
      { t: "code", v: "x = 1" },
      { t: "text", v: " " },
      { t: "link", href: "https://nexusmods.com", c: [{ t: "text", v: "Seite" }] },
      { t: "text", v: " " },
      { t: "link", href: "https://a.de/b", c: [{ t: "text", v: "https://a.de/b" }] },
      { t: "text", v: "." },
    ]);
    // Unterstriche in Namen sind kein Kursiv, andere Link-Arten werden nicht verlinkt
    expect(parseInline("datei_name_v2.esp")).toEqual([{ t: "text", v: "datei_name_v2.esp" }]);
    expect(parseInline("[x](javascript:alert(1))")).toEqual([{ t: "text", v: "[x](javascript:alert(1))" }]);
  });

  it("liest mehrzeilige Zitate (ohne Endlosschleife)", () => {
    expect(parseMarkdown("> eins\n> zwei\nDanach")).toEqual([
      { type: "quote", content: [{ t: "text", v: "eins\nzwei" }] },
      { type: "p", content: [{ t: "text", v: "Danach" }] },
    ]);
  });

  it("lässt HTML als Text stehen", () => {
    expect(parseMarkdown("<img src=x onerror=alert(1)>")).toEqual([{ type: "p", content: [{ t: "text", v: "<img src=x onerror=alert(1)>" }] }]);
  });

  it("baut Listen mit Checkboxen und Zeilennummern", () => {
    const text = "Plan:\n- [ ] Texturen\n- [x] Meshes\n- normal\n1. eins\n2. zwei";
    const b = parseMarkdown(text);
    expect(b.map((x) => x.type)).toEqual(["p", "list", "list"]);
    const list = b[1];
    if (list.type !== "list") throw new Error();
    expect(list.ordered).toBe(false);
    expect(list.items.map((i) => i.task)).toEqual([{ checked: false, line: 1 }, { checked: true, line: 2 }, null]);
    expect(b[2]).toMatchObject({ ordered: true });
    expect(taskCount(text)).toEqual([1, 2]);
  });

  it("schaltet Checkboxen im Text um", () => {
    const text = "- [ ] a\r\n- [x] b";
    expect(toggleTask(text, 0)).toBe("- [x] a\n- [x] b");
    expect(toggleTask(text, 1)).toBe("- [ ] a\n- [ ] b");
    expect(toggleTask("kein Punkt", 0)).toBe("kein Punkt");
    expect(toggleTask("x", 5)).toBe("x");
  });
});
