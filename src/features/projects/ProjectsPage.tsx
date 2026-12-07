// Gaming Project Manager – Übersicht aller Projekte (Modding, Content, Entwicklung …):
// Suche, Sortierung, Karten- oder Listenansicht, Archiv.
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Archive, CalendarClock, Flag, FolderKanban, LayoutGrid, List, Plus, Search, X } from "lucide-react";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import { useProjects } from "../../lib/store/projects";
import { useSettings } from "../../lib/store/settings";
import type { ProjectStatus, ProjectSummary } from "../../lib/types";
import { dueText, KIND_INFO, STATUS_INFO } from "./meta";
import { daysUntil, deadlineText, matchesFilter, matchesQuery, progressOf, SORTS, sortProjects, type ProjectFilter, type ProjectSort } from "./overview";
import { ProjectDialog } from "./ProjectDialog";
import { StatusBadge } from "./StatusBadge";
import "./projects.css";
import { LOCALE, t } from "../../lib/i18n";

/** `dot` = Status, dessen Farbe der Filter zeigt */
const FILTERS: { id: ProjectFilter; label: string; dot?: ProjectStatus }[] = [
  { id: "open", label: t("Aktiv"), dot: "active" },
  { id: "idea", label: t("Ideen"), dot: "idea" },
  { id: "paused", label: t("Pausiert"), dot: "paused" },
  { id: "done", label: t("Fertig"), dot: "done" },
  { id: "all", label: t("Alle") },
  { id: "archive", label: t("Archiv") },
];

const VIEW_KEY = "projects.view";
const SORT_KEY = "projects.sort";

export function ProjectsPage() {
  const navigate = useNavigate();
  const { projects, loaded, load } = useProjects();
  const settings = useSettings((s) => s.values);
  const setSetting = useSettings((s) => s.set);
  const [filter, setFilter] = useState<ProjectFilter>("open");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const view = settings[VIEW_KEY] === "list" ? "list" : "cards";
  const sort: ProjectSort = SORTS.some((s) => s.id === settings[SORT_KEY]) ? (settings[SORT_KEY] as ProjectSort) : "recent";

  useEffect(() => {
    void load();
  }, [load]);

  // Gibt es keine aktiven Projekte, gleich alle zeigen
  useEffect(() => {
    if (loaded && filter === "open" && projects.length > 0 && !projects.some((p) => matchesFilter(p, "open"))) setFilter("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const shown = useMemo(
    () => sortProjects(projects.filter((p) => matchesFilter(p, filter) && matchesQuery(p, query)), sort),
    [projects, filter, query, sort],
  );
  const open = (p: ProjectSummary) => navigate(`/projects/${p.id}`);

  return (
    <>
      <PageHeader
        eyebrow={t("Werkzeuge")}
        title={t("Projekte")}
        description={t("Deine Gaming-Projekte – Mods, Videos, Streams, eigene Spiele – mit Aufgaben, Meilensteinen, Notizen, Ordnern und Links.")}
        actions={
          <Button icon={<Plus />} onClick={() => setCreating(true)}>
            {t("Neues Projekt")}</Button>
        }
      />

      {projects.length > 0 && (
        <>
          <div className="dc-segmented dc-prj-filter" role="tablist" aria-label={t("Filter")}>
            {FILTERS.map((f) => (
              <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? "is-active" : undefined} onClick={() => setFilter(f.id)}>
                {f.dot && <i className={`dc-prj-dot is-st-${f.dot}`} aria-hidden />}
                {f.id === "archive" && <Archive className="dc-prj-filter__icon" aria-hidden />}
                {f.label} ({projects.filter((p) => matchesFilter(p, f.id)).length})
              </button>
            ))}
          </div>
          <div className="dc-prj-toolbar">
            <label className="dc-prj-search">
              <Search aria-hidden />
              <input className="dc-input" placeholder={t("Projekte durchsuchen …")} value={query} onChange={(e) => setQuery(e.target.value)} />
              {query && (
                <button type="button" aria-label={t("Suche leeren")} onClick={() => setQuery("")}>
                  <X />
                </button>
              )}
            </label>
            <label className="dc-prj-sort">
              <span>{t("Sortieren")}</span>
              <select className="dc-input" value={sort} onChange={(e) => void setSetting(SORT_KEY, e.target.value)}>
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="dc-segmented dc-prj-view" role="radiogroup" aria-label={t("Ansicht")}>
              <button role="radio" aria-checked={view === "cards"} className={view === "cards" ? "is-active" : undefined} title={t("Karten")} onClick={() => void setSetting(VIEW_KEY, "cards")}>
                <LayoutGrid aria-hidden /> {t("Karten")}</button>
              <button role="radio" aria-checked={view === "list"} className={view === "list" ? "is-active" : undefined} title={t("Liste")} onClick={() => void setSetting(VIEW_KEY, "list")}>
                <List aria-hidden /> {t("Liste")}</button>
            </div>
          </div>
        </>
      )}

      {loaded && projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban />}
          title={t("Noch keine Projekte")}
          text={t("Lege ein Projekt an – zum Beispiel eine Mod, eine Video-Serie oder dein eigenes Spiel – und behalte Aufgaben, Notizen, Ordner und Links an einem Ort.")}
          action={
            <Button icon={<Plus />} onClick={() => setCreating(true)}>
              {t("Erstes Projekt anlegen")}</Button>
          }
        />
      ) : shown.length === 0 ? (
        loaded && (
          <EmptyState
            compact
            icon={filter === "archive" ? <Archive /> : <FolderKanban />}
            title={query ? t("Keine Treffer") : filter === "archive" ? t("Das Archiv ist leer") : t("Keine Projekte in diesem Filter")}
            text={filter === "archive" && !query ? t("Projekte archivierst du auf ihrer Seite – sie bleiben vollständig erhalten.") : undefined}
          />
        )
      ) : view === "list" ? (
        <div className="dc-prj-list" role="list">
          {shown.map((p) => (
            <ProjectRow key={p.id} project={p} onOpen={() => open(p)} />
          ))}
        </div>
      ) : (
        <div className="dc-prj-grid">
          {shown.map((p) => (
            <ProjectCard key={p.id} project={p} onOpen={() => open(p)} />
          ))}
        </div>
      )}

      <ProjectDialog open={creating} project={null} onClose={() => setCreating(false)} onSaved={(p) => navigate(`/projects/${p.id}`)} />
    </>
  );
}

/** Deadline-Chip: rot wenn überschritten, gelb in den letzten 7 Tagen */
export function DeadlineChip({ day, done, compact }: { day: string; done?: boolean; compact?: boolean }) {
  const d = daysUntil(day);
  const cls = done ? "" : d < 0 ? " is-overdue" : d <= 7 ? " is-soon" : "";
  return (
    <span className={`dc-prj-deadline${cls}`} title={t("Deadline: {value}", { value: new Date(`${day}T00:00:00`).toLocaleDateString(LOCALE) })}>
      <Flag aria-hidden />
      {compact ? deadlineText(day) : t("Deadline {date} · {left}", { date: new Date(`${day}T00:00:00`).toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" }), left: deadlineText(day) })}
    </span>
  );
}

function DueLine({ p }: { p: ProjectSummary }) {
  if (p.tasksOverdue === 0 && !p.nextDue) return null;
  return (
    <span className={p.tasksOverdue > 0 ? "dc-prj-card__due is-overdue" : "dc-prj-card__due"}>
      {p.tasksOverdue > 0 ? <AlertTriangle /> : <CalendarClock />}
      {p.tasksOverdue > 0 ? t("{tasksOverdue} überfällig", { tasksOverdue: p.tasksOverdue }) : p.nextDue && `${p.nextDue[0]} · ${dueText(p.nextDue[1])}`}
    </span>
  );
}

export function ProjectCard({ project: p, onOpen, compact }: { project: ProjectSummary; onOpen: () => void; compact?: boolean }) {
  const Kind = KIND_INFO[p.kind].icon;
  const pct = progressOf(p);
  return (
    <button
      className={`dc-prj-card is-st-${p.status}${compact ? " is-compact" : ""}${p.archived ? " is-archived" : ""}`}
      style={{ ["--prj" as string]: p.color }}
      onClick={onOpen}
      aria-label={`${p.name} – ${STATUS_INFO[p.status].label}${p.archived ? t(" (archiviert)") : ""}`}
    >
      <span className="dc-prj-card__head">
        <span className="dc-prj-card__icon">
          <Kind />
        </span>
        <span className="dc-prj-card__title">
          <b>{p.name}</b>
          <small>
            {KIND_INFO[p.kind].label}
            {p.archived && " · archiviert"}
          </small>
        </span>
        <StatusBadge status={p.status} size={compact ? "sm" : "md"} />
      </span>
      {!compact && p.description && <span className="dc-prj-card__desc">{p.description}</span>}
      <span className="dc-prj-card__progressrow">
        <span className="dc-prj-card__progress" aria-label={t("{pct} % erledigt", { pct })}>
          <i style={{ width: `${pct}%` }} />
        </span>
        <b>{pct} %</b>
      </span>
      <span className="dc-prj-card__stats">
        <span>{p.tasksTodo} offen</span>
        <span>{t("{tasksDoing} in Arbeit", { tasksDoing: p.tasksDoing })}</span>
        <span>{p.tasksDone} erledigt</span>
        {p.milestonesTotal > 0 && (
          <span>
            {t("{milestonesDone}/{milestonesTotal} Meilensteine", { milestonesDone: p.milestonesDone, milestonesTotal: p.milestonesTotal })}</span>
        )}
      </span>
      {(p.deadline || p.tasksOverdue > 0 || p.nextDue) && (
        <span className="dc-prj-card__foot">
          {p.deadline && <DeadlineChip day={p.deadline} done={p.status === "done"} compact />}
          <DueLine p={p} />
        </span>
      )}
    </button>
  );
}

/** Kompakte Zeile für die Listenansicht */
function ProjectRow({ project: p, onOpen }: { project: ProjectSummary; onOpen: () => void }) {
  const Kind = KIND_INFO[p.kind].icon;
  const pct = progressOf(p);
  const tasks = p.tasksTodo + p.tasksDoing + p.tasksDone;
  return (
    <button role="listitem" className={`dc-prj-row is-st-${p.status}${p.archived ? " is-archived" : ""}`} style={{ ["--prj" as string]: p.color }} onClick={onOpen}>
      <span className="dc-prj-row__icon">
        <Kind />
      </span>
      <span className="dc-prj-row__name">
        <b>{p.name}</b>
        <small>{p.description || KIND_INFO[p.kind].label}</small>
      </span>
      <StatusBadge status={p.status} size="sm" />
      <span className="dc-prj-row__progress" title={t("{tasksDone} von {tasks} Aufgaben erledigt", { tasksDone: p.tasksDone, tasks })}>
        <span className="dc-prj-card__progress">
          <i style={{ width: `${pct}%` }} />
        </span>
        <b>{pct} %</b>
      </span>
      <span className="dc-prj-row__tasks">{tasks ? t("{tasksDone}/{tasks} Aufgaben", { tasksDone: p.tasksDone, tasks }) : t("keine Aufgaben")}</span>
      <span className="dc-prj-row__deadline">{p.deadline ? <DeadlineChip day={p.deadline} done={p.status === "done"} compact /> : <DueLine p={p} />}</span>
    </button>
  );
}
