import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { NotebookPen, Pin } from "lucide-react";
import { EmptyState } from "../../../components/ui";
import { api, isTauri } from "../../../lib/api";
import type { Note } from "../../../lib/types";

/** Angeheftete (sonst die neuesten) Notizen aus dem Notizblock. */
export function NotesWidget() {
  const [notes, setNotes] = useState<Note[] | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    api.listNotes().then(setNotes).catch(() => setNotes([]));
  }, []);

  if (!notes) return null;
  if (!notes.length) {
    return <EmptyState compact icon={<NotebookPen />} title="Keine Notizen" text="Notizen legst du in den Quick Tools an." />;
  }

  return (
    <ul className="dc-noteswidget">
      {notes.slice(0, 3).map((n) => (
        <li key={n.id}>
          <Link to="/tools">
            <b>
              {n.pinned && <Pin />}
              {n.title || "Notiz"}
            </b>
            <span>{n.content.trim() || "—"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
