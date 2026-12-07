// Kleiner, sicherer Markdown-Parser für Projektnotizen. Erzeugt einen Baum, den React als Text rendert –
// HTML im Text bleibt Text (kein innerHTML). Unterstützt: Überschriften (#, ##, ###), **fett**, *kursiv*,
// `Code`, Codeblöcke (```), Listen (-, *, 1.), Checkboxen (- [ ] / - [x]), Zitate (>), Trennlinien (---), Links.

export type Inline =
  | { t: "text"; v: string }
  | { t: "b"; c: Inline[] }
  | { t: "i"; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "link"; href: string; c: Inline[] };

export interface ListItem {
  content: Inline[];
  /** Checkbox mit Zeilennummer im Text (zum Umschalten) */
  task: { checked: boolean; line: number } | null;
}

export type Block =
  | { type: "h"; level: 1 | 2 | 3; content: Inline[] }
  | { type: "p"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: ListItem[] }
  | { type: "quote"; content: Inline[] }
  | { type: "code"; text: string }
  | { type: "hr" };

const INLINE =
  /`([^`\n]+)`|\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])|(?<![\w_])_(?![\s_])(.+?)(?<![\s_])_(?![\w_])|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?"'])/g;

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  const push = (v: string) => {
    if (!v) return;
    const prev = out[out.length - 1];
    if (prev?.t === "text") prev.v += v;
    else out.push({ t: "text", v });
  };
  for (const m of src.matchAll(INLINE)) {
    const at = m.index ?? 0;
    push(src.slice(last, at));
    last = at + m[0].length;
    if (m[1] !== undefined) out.push({ t: "code", v: m[1] });
    else if (m[2] !== undefined || m[3] !== undefined) out.push({ t: "b", c: parseInline(m[2] ?? m[3]) });
    else if (m[4] !== undefined || m[5] !== undefined) out.push({ t: "i", c: parseInline(m[4] ?? m[5]) });
    else if (m[6] !== undefined) out.push({ t: "link", href: m[7], c: parseInline(m[6]) });
    else out.push({ t: "link", href: m[8], c: [{ t: "text", v: m[8] }] });
  }
  push(src.slice(last));
  return out;
}

const RE_FENCE = /^\s*```/;
const RE_HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RE_HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const RE_ITEM = /^\s*([-*+]|\d{1,3}[.)])\s+(.*)$/;
const RE_TASK = /^\[( |x|X)\]\s+(.*)$/;
const RE_QUOTE = /^\s{0,3}>\s?(.*)$/;

export function parseMarkdown(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  const isSpecial = (l: string) => RE_FENCE.test(l) || RE_HEAD.test(l) || RE_HR.test(l) || RE_ITEM.test(l) || RE_QUOTE.test(l);

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (RE_FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !RE_FENCE.test(lines[i])) body.push(lines[i++]);
      i++; // schließende ``` (falls vorhanden)
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }
    const head = RE_HEAD.exec(line);
    if (head) {
      blocks.push({ type: "h", level: Math.min(head[1].length, 3) as 1 | 2 | 3, content: parseInline(head[2]) });
      i++;
      continue;
    }
    if (RE_HR.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }
    const item = RE_ITEM.exec(line);
    if (item) {
      const ordered = /\d/.test(item[1]);
      const items: ListItem[] = [];
      while (i < lines.length) {
        const m = RE_ITEM.exec(lines[i]);
        if (!m || /\d/.test(m[1]) !== ordered || RE_HR.test(lines[i])) break;
        const task = RE_TASK.exec(m[2]);
        items.push(
          task
            ? { content: parseInline(task[2]), task: { checked: task[1] !== " ", line: i } }
            : { content: parseInline(m[2]), task: null },
        );
        i++;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }
    if (RE_QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && RE_QUOTE.test(lines[i])) body.push(RE_QUOTE.exec(lines[i++])![1]);
      blocks.push({ type: "quote", content: parseInline(body.join("\n")) });
      continue;
    }
    const body: string[] = [];
    while (i < lines.length && lines[i].trim() && (body.length === 0 || !isSpecial(lines[i]))) body.push(lines[i++]);
    blocks.push({ type: "p", content: parseInline(body.join("\n")) });
  }
  return blocks;
}

/** Schaltet die Checkbox in Zeile `line` um und gibt den neuen Text zurück. */
export function toggleTask(text: string, line: number): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const l = lines[line];
  if (l === undefined) return text;
  lines[line] = l.replace(/^(\s*(?:[-*+]|\d{1,3}[.)])\s+)\[( |x|X)\]/, (_, pre: string, mark: string) => `${pre}[${mark === " " ? "x" : " "}]`);
  return lines.join("\n");
}

/** Anzahl erledigter / aller Checkboxen in den Notizen */
export function taskCount(text: string): [number, number] {
  let done = 0;
  let total = 0;
  for (const b of parseMarkdown(text)) {
    if (b.type !== "list") continue;
    for (const it of b.items) {
      if (!it.task) continue;
      total++;
      if (it.task.checked) done++;
    }
  }
  return [done, total];
}
