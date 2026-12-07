// Projektnotizen mit Markdown: Bearbeiten oder Vorschau, speichern automatisch. Checkboxen in der Vorschau
// lassen sich direkt abhaken (ändert den Text).
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Bold, Code, Eye, Heading2, Italic, Link2, List, ListChecks, NotebookPen, Pencil } from "lucide-react";
import { Card } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import { parseMarkdown, taskCount, toggleTask, type Inline } from "./markdown";

function renderInline(nodes: Inline[]): ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case "text":
        return (
          <Fragment key={i}>
            {n.v.split("\n").map((part, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {part}
              </Fragment>
            ))}
          </Fragment>
        );
      case "b":
        return <strong key={i}>{renderInline(n.c)}</strong>;
      case "i":
        return <em key={i}>{renderInline(n.c)}</em>;
      case "code":
        return <code key={i}>{n.v}</code>;
      case "link":
        return (
          <a
            key={i}
            href={n.href}
            title={n.href}
            onClick={(e) => {
              e.preventDefault();
              api.projectOpenLink(n.href).catch((err) => toast.error(errorText(err)));
            }}
          >
            {renderInline(n.c)}
          </a>
        );
    }
  });
}

export function Markdown({ text, onToggle }: { text: string; onToggle?: (line: number) => void }) {
  return (
    <div className="dc-md">
      {parseMarkdown(text).map((b, i) => {
        switch (b.type) {
          case "h": {
            const H = (`h${b.level + 2}` as "h3" | "h4" | "h5");
            return <H key={i}>{renderInline(b.content)}</H>;
          }
          case "p":
            return <p key={i}>{renderInline(b.content)}</p>;
          case "quote":
            return <blockquote key={i}>{renderInline(b.content)}</blockquote>;
          case "code":
            return (
              <pre key={i}>
                <code>{b.text}</code>
              </pre>
            );
          case "hr":
            return <hr key={i} />;
          case "list": {
            const L = b.ordered ? "ol" : "ul";
            return (
              <L key={i} className={b.items.some((it) => it.task) ? "has-tasks" : undefined}>
                {b.items.map((it, j) =>
                  it.task ? (
                    <li key={j} className={`dc-md__task${it.task.checked ? " is-done" : ""}`}>
                      <label>
                        <input type="checkbox" checked={it.task.checked} disabled={!onToggle} onChange={() => onToggle?.(it.task!.line)} />
                        <span>{renderInline(it.content)}</span>
                      </label>
                    </li>
                  ) : (
                    <li key={j}>{renderInline(it.content)}</li>
                  ),
                )}
              </L>
            );
          }
        }
      })}
    </div>
  );
}

type Wrap = { label: string; icon: typeof Bold; apply: (sel: string) => [string, number?] };
/** Formatierungsknöpfe: [neuer Text, Cursor-Versatz ab Start] */
const TOOLS: Wrap[] = [
  { label: "Überschrift", icon: Heading2, apply: (s) => [`## ${s || "Überschrift"}`] },
  { label: "Fett", icon: Bold, apply: (s) => [`**${s || "fett"}**`] },
  { label: "Kursiv", icon: Italic, apply: (s) => [`*${s || "kursiv"}*`] },
  { label: "Code", icon: Code, apply: (s) => [s.includes("\n") ? `\`\`\`\n${s}\n\`\`\`` : `\`${s || "code"}\``] },
  { label: "Liste", icon: List, apply: (s) => [(s || "Punkt").split("\n").map((l) => `- ${l}`).join("\n")] },
  { label: "Checkliste", icon: ListChecks, apply: (s) => [(s || "Aufgabe").split("\n").map((l) => `- [ ] ${l}`).join("\n")] },
  { label: "Link", icon: Link2, apply: (s) => [`[${s || "Linktext"}](https://)`] },
];

export function ProjectNotes({ projectId, initial }: { projectId: number; initial: string }) {
  const [text, setText] = useState(initial);
  const [mode, setMode] = useState<"edit" | "view">(initial.trim() ? "view" : "edit");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(text);
  const area = useRef<HTMLTextAreaElement>(null);
  latest.current = text;

  // Beim Verlassen noch nicht gespeicherte Änderungen sichern
  useEffect(() => {
    return () => {
      if (timer.current) {
        window.clearTimeout(timer.current);
        void api.projectSetNotes(projectId, latest.current).catch(() => undefined);
      }
    };
  }, [projectId]);

  const onChange = (value: string, delay = 700) => {
    setText(value);
    setStatus("idle");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      timer.current = undefined;
      setStatus("saving");
      try {
        await api.projectSetNotes(projectId, value);
        setStatus("saved");
      } catch (e) {
        setStatus("error");
        toast.error(errorText(e));
      }
    }, delay);
  };

  const format = (tool: Wrap) => {
    const el = area.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const [snippet] = tool.apply(text.slice(a, b));
    const next = text.slice(0, a) + snippet + text.slice(b);
    if (next.length > 50000) return;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a, a + snippet.length);
    });
  };

  const [done, total] = taskCount(text);
  const label = { idle: "", saving: "Speichert …", saved: "Gespeichert", error: "Fehler beim Speichern" }[status];
  return (
    <Card
      title="Notizen"
      icon={<NotebookPen />}
      className="dc-prj-notescard"
      action={
        <span className="dc-prj-notes__head">
          {total > 0 && (
            <span className="dc-prj-notes__count" title="Abgehakte Punkte in den Notizen">
              <ListChecks /> {done}/{total}
            </span>
          )}
          <span className="dc-savestate">{label}</span>
          <span className="dc-segmented" role="radiogroup" aria-label="Ansicht">
            <button role="radio" aria-checked={mode === "edit"} className={mode === "edit" ? "is-active" : undefined} onClick={() => setMode("edit")}>
              <Pencil /> Bearbeiten
            </button>
            <button role="radio" aria-checked={mode === "view"} className={mode === "view" ? "is-active" : undefined} onClick={() => setMode("view")}>
              <Eye /> Vorschau
            </button>
          </span>
        </span>
      }
    >
      {mode === "edit" ? (
        <>
          <div className="dc-prj-notes__tools" role="toolbar" aria-label="Formatieren">
            {TOOLS.map((t) => (
              <button key={t.label} type="button" className="dc-iconbtn" title={t.label} aria-label={t.label} onClick={() => format(t)}>
                <t.icon />
              </button>
            ))}
            <span className="dc-prj-notes__hint">Markdown: # Überschrift · **fett** · *kursiv* · - [ ] Checkbox</span>
          </div>
          <textarea
            ref={area}
            className="dc-input dc-prj-notes"
            placeholder="Ideen, Abläufe, Versionshinweise … (wird automatisch gespeichert)"
            value={text}
            maxLength={50000}
            onChange={(e) => onChange(e.target.value)}
          />
        </>
      ) : text.trim() ? (
        <Markdown text={text} onToggle={(line) => onChange(toggleTask(text, line), 300)} />
      ) : (
        <p className="dc-muted">
          Noch keine Notizen.{" "}
          <button type="button" className="dc-linkbtn" onClick={() => setMode("edit")}>
            Jetzt schreiben
          </button>
        </p>
      )}
    </Card>
  );
}
