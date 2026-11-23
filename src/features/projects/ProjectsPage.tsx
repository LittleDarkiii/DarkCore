// Gaming Project Manager – Übersicht aller Projekte (Modding, Content, Entwicklung …).
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarClock, FolderKanban, Plus } from "lucide-react";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import { useProjects } from "../../lib/store/projects";
import type { ProjectStatus, ProjectSummary } from "../../lib/types";
import { dueText, KIND_INFO, STATUS_INFO } from "./meta";
import { ProjectDialog } from "./ProjectDialog";
import { StatusBadge } from "./StatusBadge";
import "./projects.css";

type Filter = "open" | ProjectStatus | "all";

/** `dot` = Status, dessen Farbe der Filter zeigt */
const FILTERS: { id: Filter; label: string; dot?: ProjectStatus }[] = [
  { id: "open", label: "Aktiv", dot: "active" },
  { id: "idea", label: "Ideen", dot: "idea" },
  { id: "paused", label: "Pausiert", dot: "paused" },
  { id: "done", label: "Fertig", dot: "done" },
  { id: "all", label: "Alle" },
];

const matches = (p: ProjectSummary, f: Filter) => (f === "all" ? true : f === "open" ? p.status === "active" : p.status === f);

export function ProjectsPage() {
  const navigate = useNavigate();
  const { projects, loaded, load } = useProjects();
  const [filter, setFilter] = useState<Filter>("open");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  // Gibt es keine aktiven Projekte, gleich alle zeigen
  useEffect(() => {
    if (loaded && filter === "open" && projects.length > 0 && !projects.some((p) => p.status === "active")) setFilter("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const shown = projects.filter((p) => matches(p, filter));

  return (
    <>
      <PageHeader
        eyebrow="Werkzeuge"
        title="Projekte"
        description="Deine Gaming-Projekte – Mods, Videos, Streams, eigene Spiele – mit Aufgaben, Notizen, Ordnern und Links."
        actions={
          <Button icon={<Plus />} onClick={() => setCreating(true)}>
            Neues Projekt
          </Button>
        }
      />

      {projects.length > 0 && (
        <div className="dc-segmented dc-prj-filter" role="tablist" aria-label="Filter">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? "is-active" : undefined} onClick={() => setFilter(f.id)}>
              {f.dot && <i className={`dc-prj-dot is-st-${f.dot}`} aria-hidden />}
              {f.label} ({projects.filter((p) => matches(p, f.id)).length})
            </button>
          ))}
        </div>
      )}

      {loaded && projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban />}
          title="Noch keine Projekte"
          text="Lege ein Projekt an – zum Beispiel eine Mod, eine Video-Serie oder dein eigenes Spiel – und behalte Aufgaben, Notizen, Ordner und Links an einem Ort."
          action={
            <Button icon={<Plus />} onClick={() => setCreating(true)}>
              Erstes Projekt anlegen
            </Button>
          }
        />
      ) : shown.length === 0 ? (
        loaded && <EmptyState compact icon={<FolderKanban />} title="Keine Projekte in diesem Filter" />
      ) : (
        <div className="dc-prj-grid">
          {shown.map((p) => (
            <ProjectCard key={p.id} project={p} onOpen={() => navigate(`/projects/${p.id}`)} />
          ))}
        </div>
      )}

      <ProjectDialog open={creating} project={null} onClose={() => setCreating(false)} onSaved={(p) => navigate(`/projects/${p.id}`)} />
    </>
  );
}

export function ProjectCard({ project: p, onOpen, compact }: { project: ProjectSummary; onOpen: () => void; compact?: boolean }) {
  const Kind = KIND_INFO[p.kind].icon;
  const total = p.tasksTodo + p.tasksDoing + p.tasksDone;
  const pct = total ? Math.round((p.tasksDone / total) * 100) : 0;
  return (
    <button
      className={`dc-prj-card is-st-${p.status}${compact ? " is-compact" : ""}`}
      style={{ ["--prj" as string]: p.color }}
      onClick={onOpen}
      aria-label={`${p.name} – ${STATUS_INFO[p.status].label}`}
    >
      <span className="dc-prj-card__head">
        <span className="dc-prj-card__icon">
          <Kind />
        </span>
        <span className="dc-prj-card__title">
          <b>{p.name}</b>
          <small>{KIND_INFO[p.kind].label}</small>
        </span>
        <StatusBadge status={p.status} size={compact ? "sm" : "md"} />
      </span>
      {!compact && p.description && <span className="dc-prj-card__desc">{p.description}</span>}
      <span className="dc-prj-card__progress" aria-label={`${pct} % erledigt`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <span className="dc-prj-card__stats">
        <span>{p.tasksTodo} offen</span>
        <span>{p.tasksDoing} in Arbeit</span>
        <span>{p.tasksDone} erledigt</span>
      </span>
      {(p.tasksOverdue > 0 || p.nextDue) && (
        <span className={p.tasksOverdue > 0 ? "dc-prj-card__due is-overdue" : "dc-prj-card__due"}>
          {p.tasksOverdue > 0 ? <AlertTriangle /> : <CalendarClock />}
          {p.tasksOverdue > 0
            ? `${p.tasksOverdue} überfällig`
            : p.nextDue && `${p.nextDue[0]} · ${dueText(p.nextDue[1])}`}
        </span>
      )}
    </button>
  );
}
