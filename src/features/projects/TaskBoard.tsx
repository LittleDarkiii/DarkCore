// Project Manager: Aufgaben-Board mit drei Spalten. Ziehen & Ablegen oder Pfeile zum Verschieben.
// Dazu Labels (farbig, je Projekt), Checklisten pro Aufgabe und eine Filterleiste.
import { useState, type DragEvent } from "react";
import { ArrowLeft, ArrowRight, CalendarClock, Check, Filter, ListChecks, NotebookText, Plus, Tags, Trash2, X } from "lucide-react";
import { Button, ConfirmDialog, Field, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { errorText } from "../../lib/format";
import { toast } from "../../lib/store/toasts";
import type { ProjectLabel, ProjectTask, TaskPriority, TaskStatus } from "../../lib/types";
import { COLUMN_INFO, COLUMNS, dueState, dueText, PRIORITIES, PRIORITY_INFO, PROJECT_COLORS } from "./meta";
import { checklistProgress, DUE_FILTERS, isFiltered, matchesTask, NO_FILTER, type DueFilter, type TaskFilter } from "./taskfilter";
import { t } from "../../lib/i18n";

interface Props {
  projectId: number;
  tasks: ProjectTask[];
  labels: ProjectLabel[];
  onChange: (tasks: ProjectTask[]) => void;
  onLabelsChange: (labels: ProjectLabel[]) => void;
}

const byPosition = (a: ProjectTask, b: ProjectTask) => a.position - b.position || a.id - b.id;

export function TaskBoard({ projectId, tasks, labels, onChange, onLabelsChange }: Props) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [overCol, setOverCol] = useState<TaskStatus | null>(null);
  const [editing, setEditing] = useState<ProjectTask | null>(null);
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState<TaskFilter>(NO_FILTER);
  const [labelsOpen, setLabelsOpen] = useState(false);

  const column = (s: TaskStatus) => tasks.filter((task) => task.status === s).sort(byPosition);
  const labelById = new Map(labels.map((l) => [l.id, l]));
  const filtered = isFiltered(filter);
  const visible = tasks.filter((task) => matchesTask(task, filter)).length;

  /** Aufgabe in eine Spalte verschieben (optional vor eine andere Aufgabe). */
  async function move(taskId: number, to: TaskStatus, beforeId: number | null = null) {
    const ids = column(to)
      .map((task) => task.id)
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
      // Ein aktiver Label-Filter gilt gleich für die neue Aufgabe – sonst wäre sie sofort unsichtbar
      const task = await api.taskCreate(projectId, {
        title,
        details: "",
        status: "todo",
        priority: filter.priority === "all" ? "normal" : filter.priority,
        dueDate: null,
        labels: filter.label === "all" ? [] : [filter.label],
      });
      onChange([...tasks, task]);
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
    <>
      <div className="dc-board-filter" role="group" aria-label={t("Aufgaben filtern")}>
        <Filter className="dc-board-filter__icon" aria-hidden />
        <div className="dc-board-filter__prio" role="radiogroup" aria-label={t("Priorität")}>
          <button role="radio" aria-checked={filter.priority === "all"} className={filter.priority === "all" ? "is-on" : undefined} onClick={() => setFilter({ ...filter, priority: "all" })}>
            {t("Alle")}</button>
          {PRIORITIES.map((p) => {
            const Icon = PRIORITY_INFO[p].icon;
            return (
              <button
                key={p}
                role="radio"
                aria-checked={filter.priority === p}
                className={`is-pr-${p}${filter.priority === p ? " is-on" : ""}`}
                onClick={() => setFilter({ ...filter, priority: filter.priority === p ? "all" : p })}
              >
                <Icon aria-hidden />
                {PRIORITY_INFO[p].label}
              </button>
            );
          })}
        </div>
        <select className="dc-input dc-board-filter__due" aria-label={t("Fälligkeit")} value={filter.due} onChange={(e) => setFilter({ ...filter, due: e.target.value as DueFilter })}>
          {DUE_FILTERS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        {labels.length > 0 && (
          <div className="dc-board-filter__labels" role="radiogroup" aria-label={t("Label")}>
            {labels.map((l) => (
              <button
                key={l.id}
                role="radio"
                aria-checked={filter.label === l.id}
                className={`dc-label${filter.label === l.id ? " is-on" : ""}`}
                style={{ ["--lbl" as string]: l.color }}
                onClick={() => setFilter({ ...filter, label: filter.label === l.id ? "all" : l.id })}
              >
                <i aria-hidden />
                {l.name}
              </button>
            ))}
          </div>
        )}
        <span className="dc-board-filter__spacer" />
        {filtered && (
          <>
            <span className="dc-board-filter__count">
              {t("{visible} von {total}", { visible, total: tasks.length })}
            </span>
            <Button size="sm" variant="ghost" icon={<X />} onClick={() => setFilter(NO_FILTER)}>
              {t("Filter zurücksetzen")}</Button>
          </>
        )}
        <Button size="sm" variant="secondary" icon={<Tags />} onClick={() => setLabelsOpen(true)}>
          {t("Labels")}</Button>
      </div>

      <div className="dc-board">
        {COLUMNS.map((col, ci) => {
          const all = column(col);
          const items = all.filter((task) => matchesTask(task, filter));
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
                <span>{filtered ? `${items.length}/${all.length}` : all.length}</span>
              </header>

              {col === "todo" && (
                <form
                  className="dc-board__add"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void add();
                  }}
                >
                  <input className="dc-input" placeholder={t("Neue Aufgabe …")} value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} />
                  <button className="dc-iconbtn" type="submit" title={t("Aufgabe hinzufügen")} disabled={!draft.trim()}>
                    <Plus />
                  </button>
                </form>
              )}

              <ul className="dc-board__list">
                {items.map((task) => {
                  const state = task.dueDate && task.status !== "done" ? dueState(task.dueDate) : null;
                  const [checked, total] = checklistProgress(task);
                  const taskLabels = task.labels.map((id) => labelById.get(id)).filter((l): l is ProjectLabel => !!l);
                  return (
                    <li
                      key={task.id}
                      className={["dc-task", `is-pr-${task.priority}`, dragId === task.id && "is-dragging", task.status === "done" && "is-done"].filter(Boolean).join(" ")}
                      draggable
                      onDragStart={(e) => {
                        setDragId(task.id);
                        e.dataTransfer.setData("text/plain", String(task.id));
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverCol(null);
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => onDrop(e, col, task.id)}
                    >
                      <button className="dc-task__main" onClick={() => setEditing(task)} aria-label={t("{title} bearbeiten", { title: task.title })}>
                        <b>{task.title}</b>
                        {taskLabels.length > 0 && (
                          <span className="dc-task__labels">
                            {taskLabels.map((l) => (
                              <span key={l.id} className="dc-label is-sm" style={{ ["--lbl" as string]: l.color }}>
                                <i aria-hidden />
                                {l.name}
                              </span>
                            ))}
                          </span>
                        )}
                        <span className="dc-task__meta">
                          <PriorityTag priority={task.priority} />
                          {task.dueDate && (
                            <span className={state ? `dc-task__due is-${state}` : "dc-task__due"} title={t("Fällig am {value}", { value: task.dueDate.split("-").reverse().join(".") })}>
                              <CalendarClock /> {task.status === "done" ? task.dueDate.split("-").reverse().join(".") : dueText(task.dueDate)}
                            </span>
                          )}
                          {total > 0 && (
                            <span className={`dc-task__check${checked === total ? " is-complete" : ""}`} title={t("Checkliste: {checked} von {total} erledigt", { checked, total })}>
                              <ListChecks /> {checked}/{total}
                            </span>
                          )}
                          {task.details.trim() && (
                            <span className="dc-task__hasdetails" title={t("Hat eine Beschreibung")}>
                              <NotebookText />
                            </span>
                          )}
                        </span>
                      </button>
                      {task.details.trim() && (
                        <div className="dc-task__details" role="tooltip">
                          {task.details.trim()}
                        </div>
                      )}
                      <span className="dc-task__move">
                        {ci > 0 && (
                          <button className="dc-iconbtn" title={t("Nach „{label}“", { label: COLUMN_INFO[COLUMNS[ci - 1]].label })} onClick={() => void move(task.id, COLUMNS[ci - 1])}>
                            <ArrowLeft />
                          </button>
                        )}
                        {ci < COLUMNS.length - 1 && (
                          <button className="dc-iconbtn" title={t("Nach „{label}“", { label: COLUMN_INFO[COLUMNS[ci + 1]].label })} onClick={() => void move(task.id, COLUMNS[ci + 1])}>
                            <ArrowRight />
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
                {items.length === 0 && (
                  <li className="dc-board__empty">{filtered && all.length > 0 ? t("Nichts passt zum Filter") : col === "todo" ? t("Keine offenen Aufgaben") : t("Hierher ziehen")}</li>
                )}
              </ul>
            </section>
          );
        })}

        <TaskDialog
          task={editing}
          labels={labels}
          onClose={() => setEditing(null)}
          onSaved={(task) => onChange(tasks.map((x) => (x.id === task.id ? task : x)))}
          onDeleted={(id) => onChange(tasks.filter((x) => x.id !== id))}
          onManageLabels={() => setLabelsOpen(true)}
        />
        <LabelsDialog
          open={labelsOpen}
          projectId={projectId}
          labels={labels}
          onClose={() => setLabelsOpen(false)}
          onChange={(next) => {
            onLabelsChange(next);
            // gelöschte Labels aus Aufgaben und Filter entfernen
            const ids = new Set(next.map((l) => l.id));
            if (filter.label !== "all" && !ids.has(filter.label)) setFilter({ ...filter, label: "all" });
            if (tasks.some((task) => task.labels.some((id) => !ids.has(id)))) onChange(tasks.map((task) => ({ ...task, labels: task.labels.filter((id) => ids.has(id)) })));
          }}
        />
      </div>
    </>
  );
}

interface DraftItem {
  key: number;
  text: string;
  done: boolean;
}

function TaskDialog({
  task,
  labels,
  onClose,
  onSaved,
  onDeleted,
  onManageLabels,
}: {
  task: ProjectTask | null;
  labels: ProjectLabel[];
  onClose: () => void;
  onSaved: (task: ProjectTask) => void;
  onDeleted: (id: number) => void;
  onManageLabels: () => void;
}) {
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [due, setDue] = useState("");
  const [labelIds, setLabelIds] = useState<number[]>([]);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [newItem, setNewItem] = useState("");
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
    setLabelIds(task.labels);
    setItems(task.checklist.map((c) => ({ key: c.id, text: c.text, done: c.done })));
    setNewItem("");
  }
  if (!task && loadedId !== null) setLoadedId(null);

  const addItem = () => {
    const text = newItem.trim();
    if (!text || items.length >= 30) return;
    setItems([...items, { key: -Date.now(), text, done: false }]);
    setNewItem("");
  };
  const toggleLabel = (id: number) => setLabelIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  async function save() {
    if (!task) return;
    // ein noch nicht übernommener Punkt im Eingabefeld zählt mit
    const pending = newItem.trim() ? [{ text: newItem.trim(), done: false }] : [];
    const checklist = [...items.map((i) => ({ text: i.text.trim(), done: i.done })), ...pending].filter((i) => i.text);
    try {
      onSaved(
        await api.taskUpdate(task.id, {
          title,
          details,
          status,
          priority,
          dueDate: due || null,
          labels: labelIds.filter((id) => labels.some((l) => l.id === id)),
          checklist: checklist.slice(0, 30),
        }),
      );
      onClose();
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const doneCount = items.filter((i) => i.done).length;

  return (
    <>
      <Modal
        open={task !== null}
        title={t("Aufgabe")}
        onClose={onClose}
        width={560}
        footer={
          <>
            <Button variant="ghost" icon={<Trash2 />} onClick={() => setConfirm(true)}>
              {t("Löschen")}</Button>
            <span style={{ flex: 1 }} />
            <Button variant="ghost" onClick={onClose}>
              {t("Abbrechen")}</Button>
            <Button onClick={() => void save()} disabled={!title.trim()}>
              {t("Speichern")}</Button>
          </>
        }
      >
        <div className="dc-prj-form">
          <Field label={t("Aufgabe")} required>
            <input className="dc-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={t("Details")} hint={t("Optional")}>
            <textarea className="dc-input dc-prj-desc" value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} />
          </Field>
          <Field label={items.length ? t("Checkliste ({doneCount}/{length})", { doneCount, length: items.length }) : t("Checkliste")} hint={t("Optional – Teilschritte zum Abhaken")}>
            <div className="dc-checklist">
              {items.length > 0 && (
                <div className="dc-checklist__bar" aria-hidden>
                  <i style={{ width: `${Math.round((doneCount / items.length) * 100)}%` }} />
                </div>
              )}
              <ul>
                {items.map((it, idx) => (
                  <li key={it.key} className={it.done ? "is-done" : undefined}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={it.done}
                      className="dc-checklist__box"
                      title={it.done ? t("Als offen markieren") : t("Abhaken")}
                      onClick={() => setItems(items.map((x, i) => (i === idx ? { ...x, done: !x.done } : x)))}
                    >
                      {it.done && <Check />}
                    </button>
                    <input
                      className="dc-input"
                      value={it.text}
                      maxLength={200}
                      aria-label={t("Punkt {value}", { value: idx + 1 })}
                      onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)))}
                    />
                    <button type="button" className="dc-iconbtn" title={t("Punkt entfernen")} onClick={() => setItems(items.filter((_, i) => i !== idx))}>
                      <X />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="dc-checklist__add">
                <input
                  className="dc-input"
                  placeholder={items.length >= 30 ? t("Höchstens 30 Punkte") : t("Neuer Punkt … (Enter)")}
                  value={newItem}
                  maxLength={200}
                  disabled={items.length >= 30}
                  onChange={(e) => setNewItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addItem();
                    }
                  }}
                />
                <button type="button" className="dc-iconbtn" title={t("Punkt hinzufügen")} disabled={!newItem.trim() || items.length >= 30} onClick={addItem}>
                  <Plus />
                </button>
              </div>
            </div>
          </Field>
          <Field label={t("Labels")} hint={labels.length ? undefined : t("Lege zuerst Labels für dieses Projekt an.")}>
            <div className="dc-labelpick">
              {labels.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="checkbox"
                  aria-checked={labelIds.includes(l.id)}
                  className={`dc-label${labelIds.includes(l.id) ? " is-on" : ""}`}
                  style={{ ["--lbl" as string]: l.color }}
                  onClick={() => toggleLabel(l.id)}
                >
                  <i aria-hidden />
                  {l.name}
                  {labelIds.includes(l.id) && <Check className="dc-label__tick" aria-hidden />}
                </button>
              ))}
              <Button size="sm" variant="ghost" icon={<Tags />} onClick={onManageLabels}>
                {t("Labels verwalten")}</Button>
            </div>
          </Field>
          <Field label={t("Spalte")}>
            <div className="dc-prj-statuspick is-3" role="radiogroup" aria-label={t("Spalte")}>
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
          <Field label={t("Priorität")}>
            <div className="dc-prj-statuspick is-3" role="radiogroup" aria-label={t("Priorität")}>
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
          <Field label={t("Fällig am")} hint={t("Optional")}>
            <input className="dc-input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirm}
        title={t("Aufgabe löschen?")}
        message={task ? t("„{title}“ wird gelöscht.", { title: task.title }) : ""}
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

/** Labels eines Projekts anlegen, umbenennen, umfärben und löschen. */
function LabelsDialog({
  open,
  projectId,
  labels,
  onClose,
  onChange,
}: {
  open: boolean;
  projectId: number;
  labels: ProjectLabel[];
  onClose: () => void;
  onChange: (labels: ProjectLabel[]) => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(PROJECT_COLORS[3]);
  const [names, setNames] = useState<Record<number, string>>({});

  const sorted = (list: ProjectLabel[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, "de", { sensitivity: "base" }));

  const create = async () => {
    try {
      const l = await api.labelCreate(projectId, { name: name.trim(), color });
      onChange(sorted([...labels, l]));
      setName("");
      // nächste Farbe vorschlagen
      setColor(PROJECT_COLORS[(PROJECT_COLORS.indexOf(color) + 1) % PROJECT_COLORS.length]);
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  const update = async (l: ProjectLabel, patch: Partial<ProjectLabel>) => {
    const next = { ...l, ...patch };
    if (!next.name.trim() || (next.name === l.name && next.color === l.color)) return;
    try {
      const saved = await api.labelUpdate(l.id, { name: next.name.trim(), color: next.color });
      onChange(sorted(labels.map((x) => (x.id === l.id ? saved : x))));
    } catch (e) {
      toast.error(errorText(e));
      setNames((n) => ({ ...n, [l.id]: l.name }));
    }
  };
  const remove = async (l: ProjectLabel) => {
    try {
      await api.labelDelete(l.id);
      onChange(labels.filter((x) => x.id !== l.id));
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <Modal
      open={open}
      title={t("Labels")}
      onClose={onClose}
      width={560}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("Fertig")}</Button>
      }
    >
      <div className="dc-labels-edit">
        {labels.length === 0 && <p className="dc-muted">{t("Labels ordnen Aufgaben – z. B. „Texturen“, „Bug“, „Schnitt“. Jedes Projekt hat eigene.")}</p>}
        <ul>
          {labels.map((l) => (
            <li key={l.id}>
              <span className="dc-label is-on" style={{ ["--lbl" as string]: l.color }}>
                <i aria-hidden />
              </span>
              <input
                className="dc-input"
                value={names[l.id] ?? l.name}
                maxLength={30}
                aria-label={t("Name des Labels")}
                onChange={(e) => setNames({ ...names, [l.id]: e.target.value })}
                onBlur={(e) => void update(l, { name: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              />
              <ColorDots value={l.color} onPick={(c) => void update(l, { color: c })} />
              <button className="dc-iconbtn" title={t("Label löschen (wird aus allen Aufgaben entfernt)")} onClick={() => void remove(l)}>
                <Trash2 />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="dc-labels-edit__new"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void create();
          }}
        >
          <input className="dc-input" placeholder={t("Neues Label …")} value={name} maxLength={30} onChange={(e) => setName(e.target.value)} disabled={labels.length >= 20} />
          <ColorDots value={color} onPick={setColor} />
          <Button size="sm" type="submit" icon={<Plus />} disabled={!name.trim() || labels.length >= 20}>
            {t("Anlegen")}</Button>
        </form>
      </div>
    </Modal>
  );
}

function ColorDots({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <span className="dc-colordots" role="radiogroup" aria-label={t("Farbe")}>
      {PROJECT_COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value.toLowerCase() === c.toLowerCase()} aria-label={c} style={{ background: c }} onClick={() => onPick(c)} />
      ))}
    </span>
  );
}

function PriorityTag({ priority }: { priority: TaskPriority }) {
  const { label, icon: Icon } = PRIORITY_INFO[priority];
  return (
    <span className={`dc-task__prio is-pr-${priority}`} title={t("Priorität: {label}", { label })}>
      <Icon aria-hidden />
      {label}
    </span>
  );
}
