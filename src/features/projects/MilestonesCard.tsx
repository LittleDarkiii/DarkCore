// Projekt-Meilensteine: Zwischenziele mit optionalem Datum, abhakbar.
import { useState } from "react";
import { Check, Flag, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { Milestone } from "../../lib/types";
import { daysUntil, deadlineText } from "./overview";
import { LOCALE, t } from "../../lib/i18n";

const sortMilestones = (list: Milestone[]) =>
  [...list].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.id - b.id);

const dateText = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });

export function MilestonesCard({ projectId, milestones, onChange }: { projectId: number; milestones: Milestone[]; onChange: (m: Milestone[]) => void }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDue, setEditDue] = useState("");

  const done = milestones.filter((m) => m.done).length;

  const add = async () => {
    try {
      const m = await api.milestoneCreate(projectId, { title: title.trim(), dueDate: due || null });
      onChange(sortMilestones([...milestones, m]));
      setTitle("");
      setDue("");
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  const save = async (m: Milestone, patch: Partial<Milestone>) => {
    try {
      const next = { ...m, ...patch };
      const saved = await api.milestoneUpdate(m.id, { title: next.title, dueDate: next.dueDate, done: next.done });
      onChange(sortMilestones(milestones.map((x) => (x.id === m.id ? saved : x))));
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    }
  };
  const remove = async (m: Milestone) => {
    try {
      await api.milestoneDelete(m.id);
      onChange(milestones.filter((x) => x.id !== m.id));
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <Card title={t("Meilensteine")} icon={<Flag />} action={milestones.length > 0 ? <span className="dc-savestate">{done}/{milestones.length} erreicht</span> : undefined}>
      {milestones.length === 0 ? (
        <p className="dc-muted dc-prj-ms__empty">{t("Teile das Projekt in Etappen auf – z. B. „Beta fertig“ oder „Release auf Nexus“.")}</p>
      ) : (
        <ol className="dc-prj-ms">
          {milestones.map((m) => {
            const late = !m.done && m.dueDate !== null && daysUntil(m.dueDate) < 0;
            if (editId === m.id) {
              return (
                <li key={m.id} className="is-editing">
                  <form
                    className="dc-prj-ms__form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (editTitle.trim() && (await save(m, { title: editTitle.trim(), dueDate: editDue || null }))) setEditId(null);
                    }}
                  >
                    <input className="dc-input" value={editTitle} maxLength={120} autoFocus onChange={(e) => setEditTitle(e.target.value)} />
                    <input className="dc-input" type="date" value={editDue} onChange={(e) => setEditDue(e.target.value)} />
                    <button type="submit" className="dc-iconbtn" title={t("Speichern")} disabled={!editTitle.trim()}>
                      <Check />
                    </button>
                    <button type="button" className="dc-iconbtn" title={t("Abbrechen")} onClick={() => setEditId(null)}>
                      <X />
                    </button>
                  </form>
                </li>
              );
            }
            return (
              <li key={m.id} className={`${m.done ? "is-done" : ""}${late ? " is-late" : ""}`}>
                <button
                  className="dc-prj-ms__check"
                  role="checkbox"
                  aria-checked={m.done}
                  title={m.done ? t("Als offen markieren") : t("Als erreicht markieren")}
                  onClick={() => void save(m, { done: !m.done })}
                >
                  {m.done && <Check />}
                </button>
                <span className="dc-prj-ms__text">
                  <b>{m.title}</b>
                  {m.dueDate && (
                    <small>
                      {dateText(m.dueDate)}
                      {!m.done && ` · ${deadlineText(m.dueDate)}`}
                    </small>
                  )}
                </span>
                <button
                  className="dc-iconbtn"
                  title={t("Bearbeiten")}
                  onClick={() => {
                    setEditId(m.id);
                    setEditTitle(m.title);
                    setEditDue(m.dueDate ?? "");
                  }}
                >
                  <Pencil />
                </button>
                <button className="dc-iconbtn" title={t("Löschen")} onClick={() => void remove(m)}>
                  <Trash2 />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <form
        className="dc-prj-ms__form"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) void add();
        }}
      >
        <input className="dc-input" placeholder={t("Neuer Meilenstein …")} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        <input className="dc-input" type="date" value={due} title={t("Datum (optional)")} onChange={(e) => setDue(e.target.value)} />
        <Button size="sm" type="submit" variant="secondary" icon={<Plus />} disabled={!title.trim() || milestones.length >= 30}>
          {t("Hinzufügen")}</Button>
      </form>
    </Card>
  );
}
