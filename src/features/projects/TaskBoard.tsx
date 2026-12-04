// Project Manager: Aufgaben-Board mit drei Spalten. Ziehen & Ablegen oder Pfeile zum Verschieben.
import { useState, type DragEvent } from "react";
import { ArrowLeft, ArrowRight, CalendarClock, NotebookText, Plus, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, Field, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ProjectTask, TaskPriority, TaskStatus } from "../../lib/types";
import { COLUMN_INFO, COLUMNS, dueState, dueText, PRIORITIES, PRIORITY_INFO } from "./meta";

interface Props {
  projectId: number;
  tasks: ProjectTask[];
  onChange: (tasks: ProjectTask[]) => void;
}

const byPosition = (a: ProjectTask, b: ProjectTask) => a.position - b.position || a.id - b.id;

export function TaskBoard({ projectId, tasks, onChange }: Props) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [overCol, setOverCol] = useState<TaskStatus | null>(null);
  const [editing, setEditing] = useState<ProjectTask | null>(null);
  const [draft, setDraft] = useState("");

  const column = (s: TaskStatus) => tasks.filter((t) => t.status === s).sort(byPosition);

  /** Aufgabe in eine Spalte verschieben (optional vor eine andere Aufgabe). */
  async function move(taskId: number, to: TaskStatus, beforeId: number | null = null) {
    const ids = column(to)
      .map((t) => t.id)
      .filter((id) => id !== taskId);
    const at = beforeId === null ? ids.length : Math.max(0, ids.indexOf(beforeId));
    ids.splice(at, 0, taskId);
    try {
      onChange(await api.taskArrange(projectId, to, ids));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function add() {
    const title = draft.trim();
    if (!title) return;
    try {
      const t = await api.taskCreate(projectId, { title, details: "", status: "todo", priority: "normal", dueDate: null });
      onChange([...tasks, t]);
      setDraft("");
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const onDrop = (e: DragEvent, to: TaskStatus, beforeId: number | null) => {
    e.preventDefault();
    e.stopPropagation();
    const id = dragId ?? Number(e.dataTransfer.getData("text/plain"));
    setDragId(null);
    setOverCol(null);
    if (id) void move(id, to, beforeId === id ? null : beforeId);
  };

  return (
    <div className="dc-board">
      {COLUMNS.map((col, ci) => {
        const items = column(col);
        const ColIcon = COLUMN_INFO[col].icon;
        return (
          <section
            key={col}
            className={`dc-board__col is-col-${col}${overCol === col ? " is-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOverCol(col);
            }}
            onDragLeave={() => setOverCol((c) => (c === col ? null : c))}
            onDrop={(e) => onDrop(e, col, null)}
            aria-label={COLUMN_INFO[col].label}
          >
            <header className="dc-board__head">
              <h4>
                <ColIcon aria-hidden />
                {COLUMN_INFO[col].label}
              </h4>
              <span>{items.length}</span>
            </header>

            {col === "todo" && (
              <form
                className="dc-board__add"
                onSubmit={(e) => {
                  e.preventDefault();
                  void add();
                }}
              >
                <input className="dc-input" placeholder="Neue Aufgabe …" value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} />
                <button className="dc-iconbtn" type="submit" title="Aufgabe hinzufügen" disabled={!draft.trim()}>
                  <Plus />
                </button>
              </form>
            )}

            <ul className="dc-board__list">
              {items.map((t) => {
                const state = t.dueDate && t.status !== "done" ? dueState(t.dueDate) : null;
                return (
                  <li
                    key={t.id}
                    className={["dc-task", `is-pr-${t.priority}`, dragId === t.id && "is-dragging", t.status === "done" && "is-done"].filter(Boolean).join(" ")}
                    draggable
                    onDragStart={(e) => {
                      setDragId(t.id);
                      e.dataTransfer.setData("text/plain", String(t.id));
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverCol(null);
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => onDrop(e, col, t.id)}
                  >
                    <button className="dc-task__main" onClick={() => setEditing(t)} aria-label={`${t.title} bearbeiten`}>
                      <b>{t.title}</b>
                      <span className="dc-task__meta">
                        <PriorityTag priority={t.priority} />
                        {t.dueDate && (
                          <span className={state ? `dc-task__due is-${state}` : "dc-task__due"} title={`Fällig am ${t.dueDate.split("-").reverse().join(".")}`}>
                            <CalendarClock /> {t.status === "done" ? t.dueDate.split("-").reverse().join(".") : dueText(t.dueDate)}
                          </span>
                        )}
                        {t.details.trim() && (
                          <span className="dc-task__hasdetails" title="Hat eine Beschreibung">
                            <NotebookText />
                          </span>
                        )}
                      </span>
                    </button>
                    {t.details.trim() && (
                      <div className="dc-task__details" role="tooltip">
                        {t.details.trim()}
                      </div>
                    )}
                    <span className="dc-task__move">
                      {ci > 0 && (
                        <button className="dc-iconbtn" title={`Nach „${COLUMN_INFO[COLUMNS[ci - 1]].label}“`} onClick={() => void move(t.id, COLUMNS[ci - 1])}>
                          <ArrowLeft />
                        </button>
                      )}
                      {ci < COLUMNS.length - 1 && (
                        <button className="dc-iconbtn" title={`Nach „${COLUMN_INFO[COLUMNS[ci + 1]].label}“`} onClick={() => void move(t.id, COLUMNS[ci + 1])}>
                          <ArrowRight />
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
              {items.length === 0 && <li className="dc-board__empty">{col === "todo" ? "Keine offenen Aufgaben" : "Hierher ziehen"}</li>}
            </ul>
          </section>
        );
      })}

      <TaskDialog
        task={editing}
        onClose={() => setEditing(null)}
        onSaved={(t) => onChange(tasks.map((x) => (x.id === t.id ? t : x)))}
        onDeleted={(id) => onChange(tasks.filter((x) => x.id !== id))}
      />
    </div>
  );
}

function TaskDialog({
  task,
  onClose,
  onSaved,
  onDeleted,
}: {
  task: ProjectTask | null;
  onClose: () => void;
  onSaved: (t: ProjectTask) => void;
  onDeleted: (id: number) => void;
}) {
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [due, setDue] = useState("");
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);

  // Felder füllen, sobald eine andere Aufgabe geöffnet wird
  if (task && task.id !== loadedId) {
    setLoadedId(task.id);
    setTitle(task.title);
    setDetails(task.details);
    setStatus(task.status);
    setPriority(task.priority);
    setDue(task.dueDate ?? "");
  }
  if (!task && loadedId !== null) setLoadedId(null);

  async function save() {
    if (!task) return;
    try {
      onSaved(await api.taskUpdate(task.id, { title, details, status, priority, dueDate: due || null }));
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <Modal
        open={task !== null}
        title="Aufgabe"
        onClose={onClose}
        width={520}
        footer={
          <>
            <Button variant="ghost" icon={<Trash2 />} onClick={() => setConfirm(true)}>
              Löschen
            </Button>
            <span style={{ flex: 1 }} />
            <Button variant="ghost" onClick={onClose}>
              Abbrechen
            </Button>
            <Button onClick={() => void save()} disabled={!title.trim()}>
              Speichern
            </Button>
          </>
        }
      >
        <div className="dc-prj-form">
          <Field label="Aufgabe" required>
            <input className="dc-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Details" hint="Optional">
            <textarea className="dc-input dc-prj-desc" value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} />
          </Field>
          <Field label="Spalte">
            <div className="dc-prj-statuspick is-3" role="radiogroup" aria-label="Spalte">
              {COLUMNS.map((c) => {
                const Icon = COLUMN_INFO[c].icon;
                return (
                  <button key={c} type="button" role="radio" aria-checked={status === c} className={`is-col-${c}`} onClick={() => setStatus(c)}>
                    <Icon aria-hidden />
                    {COLUMN_INFO[c].label}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Priorität">
            <div className="dc-prj-statuspick is-3" role="radiogroup" aria-label="Priorität">
              {PRIORITIES.map((p) => {
                const Icon = PRIORITY_INFO[p].icon;
                return (
                  <button key={p} type="button" role="radio" aria-checked={priority === p} className={`is-pr-${p}`} onClick={() => setPriority(p)}>
                    <Icon aria-hidden />
                    {PRIORITY_INFO[p].label}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Fällig am" hint="Optional">
            <input className="dc-input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirm}
        title="Aufgabe löschen?"
        message={task ? `„${task.title}“ wird gelöscht.` : ""}
        onConfirm={async () => {
          if (!task) return;
          try {
            await api.taskDelete(task.id);
            onDeleted(task.id);
            setConfirm(false);
            onClose();
          } catch (e) {
            toast.error(errorText(e));
          }
        }}
        onClose={() => setConfirm(false)}
      />
    </>
  );
}

function PriorityTag({ priority }: { priority: TaskPriority }) {
  const { label, icon: Icon } = PRIORITY_INFO[priority];
  return (
    <span className={`dc-task__prio is-pr-${priority}`} title={`Priorität: ${label}`}>
      <Icon aria-hidden />
      {label}
    </span>
  );
}
