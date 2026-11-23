// Project Manager: ein Projekt mit Aufgaben-Board, Notizen und Ressourcen (Ordner, Dateien, Links).
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ArrowLeft, ExternalLink, File, FolderOpen, Globe, KanbanSquare, Link2, NotebookPen, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { useProjects } from "../../lib/store/projects";
import { toast } from "../../lib/store/toasts";
import type { ProjectDetail, ProjectResource, ResourceKind } from "../../lib/types";
import { KIND_INFO } from "./meta";
import { ProjectDialog } from "./ProjectDialog";
import { StatusBadge } from "./StatusBadge";
import { TaskBoard } from "./TaskBoard";
import "./projects.css";

export function ProjectPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const games = useGames((s) => s.games);
  const reloadList = useProjects((s) => s.load);
  const [data, setData] = useState<ProjectDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setData(await api.projectGet(id));
    } catch {
      setMissing(true);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (missing) {
    return (
      <EmptyState
        icon={<KanbanSquare />}
        title="Projekt nicht gefunden"
        action={
          <Button variant="secondary" icon={<ArrowLeft />} onClick={() => navigate("/projects")}>
            Zu den Projekten
          </Button>
        }
      />
    );
  }
  if (!data) return null;
  const { project: p, tasks, resources } = data;
  const Kind = KIND_INFO[p.kind].icon;
  const linkedGames = games.filter((g) => p.gameIds.includes(g.id));
  const openable = resources.some((r) => r.kind !== "file");

  const openAll = async () => {
    try {
      const n = await api.projectOpen(p.id);
      toast.success(`${n} ${n === 1 ? "Eintrag" : "Einträge"} geöffnet`);
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <div className={`dc-prj-page is-st-${p.status}`} style={{ ["--prj" as string]: p.color }}>
      <Link to="/projects" className="dc-prj-back">
        <ArrowLeft /> Alle Projekte
      </Link>

      <header className="dc-prj-hero">
        <span className="dc-prj-hero__icon">
          <Kind />
        </span>
        <div className="dc-prj-hero__main">
          <span className="dc-prj-hero__meta">
            <span className="dc-eyebrow">{KIND_INFO[p.kind].label}</span>
            <StatusBadge status={p.status} />
          </span>
          <h1>{p.name}</h1>
          {p.description && <p>{p.description}</p>}
          {linkedGames.length > 0 && (
            <div className="dc-prj-hero__games">
              {linkedGames.map((g) => (
                <Link key={g.id} to={`/games/${g.id}`} className="dc-chip">
                  {g.name}
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="dc-prj-hero__actions">
          {openable && (
            <Button icon={<ExternalLink />} onClick={() => void openAll()} title="Alle Ordner und Links des Projekts öffnen">
              Projekt öffnen
            </Button>
          )}
          <Button variant="secondary" icon={<Pencil />} onClick={() => setEditing(true)}>
            Bearbeiten
          </Button>
          <button className="dc-iconbtn" title="Projekt löschen" onClick={() => setDeleting(true)}>
            <Trash2 />
          </button>
        </div>
      </header>

      <Card title="Aufgaben" icon={<KanbanSquare />} className="dc-prj-boardcard">
        <TaskBoard
          projectId={p.id}
          tasks={tasks}
          onChange={(t) => {
            setData({ ...data, tasks: t });
            void reloadList();
          }}
        />
      </Card>

      <div className="dc-prj-cols">
        <ProjectNotes projectId={p.id} initial={p.notes} />
        <ResourcesCard projectId={p.id} resources={resources} onChange={(r) => setData({ ...data, resources: r })} />
      </div>

      <ProjectDialog
        open={editing}
        project={p}
        onClose={() => setEditing(false)}
        onSaved={() => {
          void load();
          void reloadList();
        }}
      />
      <ConfirmDialog
        open={deleting}
        title="Projekt löschen?"
        message={`„${p.name}“ wird mit allen Aufgaben, Notizen und Einträgen gelöscht. Deine Dateien und Ordner bleiben unangetastet.`}
        onConfirm={async () => {
          try {
            await api.projectDelete(p.id);
            toast.success("Projekt gelöscht");
            await reloadList();
            navigate("/projects");
          } catch (e) {
            toast.error(errorText(e));
            setDeleting(false);
          }
        }}
        onClose={() => setDeleting(false)}
      />
    </div>
  );
}

// ── Notizen (speichern automatisch) ───────────────────────────

function ProjectNotes({ projectId, initial }: { projectId: number; initial: string }) {
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(text);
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

  const onChange = (value: string) => {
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
    }, 700);
  };

  const label = { idle: "", saving: "Speichert …", saved: "Gespeichert", error: "Fehler beim Speichern" }[status];
  return (
    <Card title="Notizen" icon={<NotebookPen />} action={<span className="dc-savestate">{label}</span>}>
      <textarea
        className="dc-input dc-notes dc-prj-notes"
        placeholder="Ideen, Abläufe, Versionshinweise … (wird automatisch gespeichert)"
        value={text}
        maxLength={50000}
        onChange={(e) => onChange(e.target.value)}
      />
    </Card>
  );
}

// ── Ressourcen: Ordner, Dateien, Links ───────────────────────

const RES_ICON: Record<ResourceKind, typeof FolderOpen> = { folder: FolderOpen, file: File, url: Globe };

function ResourcesCard({
  projectId,
  resources,
  onChange,
}: {
  projectId: number;
  resources: ProjectResource[];
  onChange: (r: ProjectResource[]) => void;
}) {
  const [url, setUrl] = useState("");

  const add = async (kind: ResourceKind, target: string, label = "") => {
    try {
      const r = await api.resourceAdd(projectId, { kind, label, target });
      onChange([...resources, r]);
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    }
  };

  const pickFolder = async () => {
    const path = await openDialog({ title: "Projektordner wählen", directory: true, multiple: false });
    if (typeof path === "string") await add("folder", path);
  };
  const pickFile = async () => {
    const path = await openDialog({ title: "Datei wählen", multiple: false });
    if (typeof path === "string") await add("file", path);
  };

  const open = (r: ProjectResource) => api.resourceOpen(r.id).catch((e) => toast.error(errorText(e)));
  const remove = async (r: ProjectResource) => {
    try {
      await api.resourceDelete(r.id);
      onChange(resources.filter((x) => x.id !== r.id));
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  return (
    <Card title="Ordner, Dateien & Links" icon={<Link2 />}>
      {resources.length === 0 ? (
        <p className="dc-muted dc-prj-res__empty">Lege Projektordner, wichtige Dateien und Links ab – dann öffnest du alles mit einem Klick.</p>
      ) : (
        <ul className="dc-prj-res">
          {resources.map((r) => {
            const Icon = RES_ICON[r.kind];
            return (
              <li key={r.id}>
                <button className="dc-prj-res__open" onClick={() => void open(r)} title={r.target}>
                  <Icon />
                  <span>
                    <b>{r.label}</b>
                    <small>{r.target}</small>
                  </span>
                </button>
                <button className="dc-iconbtn" title="Entfernen (die Datei selbst bleibt erhalten)" onClick={() => void remove(r)}>
                  <X />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="dc-prj-res__add">
        <Button size="sm" variant="secondary" icon={<FolderOpen />} onClick={() => void pickFolder()} disabled={!isTauri()}>
          Ordner
        </Button>
        <Button size="sm" variant="secondary" icon={<File />} onClick={() => void pickFile()} disabled={!isTauri()}>
          Datei
        </Button>
      </div>
      <form
        className="dc-prj-res__url"
        onSubmit={async (e) => {
          e.preventDefault();
          if (url.trim() && (await add("url", url.trim()))) setUrl("");
        }}
      >
        <input className="dc-input" placeholder="https://… oder steam://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button size="sm" type="submit" variant="secondary" icon={<Plus />} disabled={!url.trim()}>
          Link
        </Button>
      </form>
      <p className="dc-prj-res__hint">Programme und Skripte werden aus Sicherheitsgründen nicht gestartet, sondern im Explorer gezeigt.</p>
    </Card>
  );
}
