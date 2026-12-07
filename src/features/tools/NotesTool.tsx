// Notizblock: mehrere Notizen, automatisch gespeichert, anheftbar.
import { useEffect, useRef, useState } from "react";
import { NotebookPen, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText, formatRelative } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { Note } from "../../lib/types";
import { t } from "../../lib/i18n";

const preview = (n: Note) => n.title || n.content.split("\n").find((l) => l.trim())?.slice(0, 60) || "Leere Notiz";

export function NotesTool() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    api
      .listNotes()
      .then((list) => {
        setNotes(list);
        setActiveId(list[0]?.id ?? null);
      })
      .catch((e) => toast.error(errorText(e)));
  }, []);

  const active = notes.find((n) => n.id === activeId) ?? null;
  const replace = (n: Note) =>
    setNotes((list) =>
      [...list.filter((x) => x.id !== n.id), n].sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id,
      ),
    );

  async function create() {
    try {
      const n = await api.createNote();
      setNotes((l) => [n, ...l]);
      setActiveId(n.id);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function togglePin() {
    if (!active) return;
    try {
      replace(await api.setNotePinned(active.id, !active.pinned));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function remove() {
    if (!active) return;
    try {
      await api.deleteNote(active.id);
      const rest = notes.filter((n) => n.id !== active.id);
      setNotes(rest);
      setActiveId(rest[0]?.id ?? null);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setConfirmDelete(false);
    }
  }

  return (
    <Card
      title={t("Notizblock")}
      icon={<NotebookPen />}
      className="dc-tools__notes"
      action={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => void create()} disabled={!isTauri()}>
          {t("Neue Notiz")}</Button>
      }
    >
      {notes.length === 0 ? (
        <EmptyState
          compact
          icon={<NotebookPen />}
          title={t("Noch keine Notizen")}
          text={t("Für Taktiken, Einkaufslisten, Turnierzeiten … – alles wird automatisch gespeichert.")}
        />
      ) : (
        <div className="dc-notes">
          <ul className="dc-notes__list">
            {notes.map((n) => (
              <li key={n.id}>
                <button className={n.id === activeId ? "is-active" : undefined} onClick={() => setActiveId(n.id)}>
                  <span className="dc-notes__title">
                    {n.pinned && <Pin />}
                    {preview(n)}
                  </span>
                  <span className="dc-notes__date">{formatRelative(n.updatedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
          {active ? (
            <NoteEditor
              key={active.id}
              note={active}
              onSaved={replace}
              onPin={() => void togglePin()}
              onDelete={() => setConfirmDelete(true)}
            />
          ) : (
            <div />
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        title={t("Notiz löschen?")}
        message={active ? t("„{active}“ wird endgültig gelöscht.", { active: preview(active) }) : ""}
        onConfirm={remove}
        onClose={() => setConfirmDelete(false)}
      />
    </Card>
  );
}

function NoteEditor({
  note,
  onSaved,
  onPin,
  onDelete,
}: {
  note: Note;
  onSaved: (n: Note) => void;
  onPin: () => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ title, content });
  latest.current = { title, content };

  const save = async () => {
    timer.current = undefined;
    setState("saving");
    try {
      onSaved(await api.updateNote(note.id, latest.current.title, latest.current.content));
      setState("saved");
    } catch (e) {
      setState("");
      toast.error(errorText(e));
    }
  };

  const schedule = () => {
    setState("");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 600);
  };

  // Ungespeicherte Änderungen beim Wechseln der Notiz sichern
  useEffect(
    () => () => {
      if (timer.current) {
        window.clearTimeout(timer.current);
        void api.updateNote(note.id, latest.current.title, latest.current.content).catch(() => undefined);
      }
    },
    [note.id],
  );

  return (
    <div className="dc-notes__editor">
      <div className="dc-notes__toolbar">
        <input
          className="dc-notes__titleinput"
          placeholder={t("Titel")}
          value={title}
          maxLength={120}
          onChange={(e) => {
            setTitle(e.target.value);
            schedule();
          }}
        />
        <span className="dc-savestate">{state === "saving" ? t("Speichert …") : state === "saved" ? t("Gespeichert") : ""}</span>
        <button className="dc-iconbtn" title={note.pinned ? t("Lösen") : t("Anheften")} onClick={onPin}>
          {note.pinned ? <PinOff /> : <Pin />}
        </button>
        <button className="dc-iconbtn" title={t("Löschen")} onClick={onDelete}>
          <Trash2 />
        </button>
      </div>
      <textarea
        className="dc-input dc-notes__text"
        placeholder={t("Schreib los …")}
        value={content}
        onChange={(e) => {
          setContent(e.target.value);
          schedule();
        }}
      />
    </div>
  );
}
