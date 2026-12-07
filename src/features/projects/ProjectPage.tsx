// Project Manager: ein Projekt mit Übersicht (Fortschritt, Deadline, Meilensteine), Aufgaben-Board,
// Markdown-Notizen und Ressourcen (Ordner, Dateien, Links) – als Tabs.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  ExternalLink,
  File,
  FolderOpen,
  Globe,
  KanbanSquare,
  LayoutDashboard,
  Link2,
  NotebookPen,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button, Card, ConfirmDialog, EmptyState } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { errorText } from "../../lib/format";
import { useGames } from "../../lib/store/games";
import { useProjects } from "../../lib/store/projects";
import { toast } from "../../lib/store/toasts";
import type { ProjectDetail, ProjectResource, ProjectTask, ResourceKind } from "../../lib/types";
import { COLUMN_INFO, dueState, dueText, KIND_INFO } from "./meta";
import { MilestonesCard } from "./MilestonesCard";
import { progressOf } from "./overview";
import { ProjectDialog } from "./ProjectDialog";
import { DeadlineChip } from "./ProjectsPage";
import { ProjectNotes } from "./ProjectNotes";
import { StatusBadge } from "./StatusBadge";
import { TaskBoard } from "./TaskBoard";
import "./projects.css";
import { t, tp } from "../../lib/i18n";

type Tab = "overview" | "tasks" | "notes" | "files";
const TABS: Tab[] = ["overview", "tasks", "notes", "files"];

export function ProjectPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const games = useGames((s) => s.games);
  const reloadList = useProjects((s) => s.load);
  const [data, setData] = useState<ProjectDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const tab: Tab = TABS.includes(params.get("tab") as Tab) ? (params.get("tab") as Tab) : "overview";
  const setTab = (task: Tab) => setParams(task === "overview" ? {} : { tab: task }, { replace: true });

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
        title={t("Projekt nicht gefunden")}
        action={
          <Button variant="secondary" icon={<ArrowLeft />} onClick={() => navigate("/projects")}>
            {t("Zu den Projekten")}</Button>
        }
      />
    );
  }
  if (!data) return null;
  const { project: p, tasks, resources, milestones, labels } = data;
  const Kind = KIND_INFO[p.kind].icon;
  const linkedGames = games.filter((g) => p.gameIds.includes(g.id));
  const openable = resources.some((r) => r.kind !== "file");
  const count = (s: ProjectTask["status"]) => tasks.filter((task) => task.status === s).length;
  const pct = progressOf({
    tasksTodo: count("todo"),
    tasksDoing: count("doing"),
    tasksDone: count("done"),
    milestonesTotal: milestones.length,
    milestonesDone: milestones.filter((m) => m.done).length,
  });

  const openAll = async () => {
    try {
      const n = await api.projectOpen(p.id);
      toast.success(tp(n, "{n} Eintrag geöffnet", "{n} Einträge geöffnet"));
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  const setArchived = async (archived: boolean) => {
    try {
      const project = await api.projectSetArchived(p.id, archived);
      setData({ ...data, project });
      void reloadList();
      toast.success(archived ? t("Projekt archiviert") : t("Projekt wiederhergestellt"));
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  const tasksChanged = (task: ProjectTask[]) => {
    setData((d) => (d ? { ...d, tasks: task } : d));
    void reloadList();
  };

  const tabInfo: { id: Tab; label: string; icon: typeof KanbanSquare; badge?: number }[] = [
    { id: "overview", label: t("Übersicht"), icon: LayoutDashboard },
    { id: "tasks", label: t("Aufgaben"), icon: KanbanSquare, badge: tasks.length - count("done") },
    { id: "notes", label: t("Notizen"), icon: NotebookPen },
    { id: "files", label: t("Dateien & Links"), icon: Link2, badge: resources.length },
  ];

  return (
    <div className={`dc-prj-page is-st-${p.status}${p.archived ? " is-archived" : ""}`} style={{ ["--prj" as string]: p.color }}>
      <Link to="/projects" className="dc-prj-back">
        <ArrowLeft /> {t("Alle Projekte")}</Link>

      {p.archived && (
        <div className="dc-prj-archived" role="status">
          <Archive aria-hidden />
          <span>{t("Dieses Projekt ist archiviert und erscheint nur noch im Archiv der Projektliste.")}</span>
          <Button size="sm" variant="secondary" icon={<ArchiveRestore />} onClick={() => void setArchived(false)}>
            {t("Wiederherstellen")}</Button>
        </div>
      )}

      <header className="dc-prj-hero">
        <span className="dc-prj-hero__icon">
          <Kind />
        </span>
        <div className="dc-prj-hero__main">
          <span className="dc-prj-hero__meta">
            <span className="dc-eyebrow">{KIND_INFO[p.kind].label}</span>
            <StatusBadge status={p.status} />
            {p.deadline && <DeadlineChip day={p.deadline} done={p.status === "done"} />}
          </span>
          <h1>{p.name}</h1>
          {p.description && <p>{p.description}</p>}
          <div className="dc-prj-hero__progress" aria-label={t("Fortschritt {pct} %", { pct })}>
            <span className="dc-prj-hero__bar">
              <i style={{ width: `${pct}%` }} />
            </span>
            <b>{pct} %</b>
            <small>
              {tasks.length > 0 ? t("{value} von {length} Aufgaben erledigt", { value: count("done"), length: tasks.length }) : milestones.length > 0 ? t("nach Meilensteinen") : t("noch keine Aufgaben")}
              {milestones.length > 0 && ` · ${milestones.filter((m) => m.done).length}/${milestones.length} Meilensteine`}
            </small>
          </div>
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
            <Button icon={<ExternalLink />} onClick={() => void openAll()} title={t("Alle Ordner und Links des Projekts öffnen")}>
              {t("Projekt öffnen")}</Button>
          )}
          <Button variant="secondary" icon={<Pencil />} onClick={() => setEditing(true)}>
            {t("Bearbeiten")}</Button>
          {!p.archived && (
            <button className="dc-iconbtn" title={t("Archivieren – bleibt erhalten, verschwindet aber aus den Listen")} onClick={() => void setArchived(true)}>
              <Archive />
            </button>
          )}
          <button className="dc-iconbtn" title={t("Projekt löschen")} onClick={() => setDeleting(true)}>
            <Trash2 />
          </button>
        </div>
      </header>

      <nav className="dc-prj-tabs" role="tablist" aria-label={t("Bereiche")}>
        {tabInfo.map((task) => (
          <button key={task.id} role="tab" aria-selected={tab === task.id} className={tab === task.id ? "is-active" : undefined} onClick={() => setTab(task.id)}>
            <task.icon aria-hidden />
            {task.label}
            {task.badge ? <span className="dc-prj-tabs__badge">{task.badge}</span> : null}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <div className="dc-prj-cols">
          <MilestonesCard projectId={p.id} milestones={milestones} onChange={(m) => {
            setData({ ...data, milestones: m });
            void reloadList();
          }} />
          <NextUpCard tasks={tasks} onOpenTasks={() => setTab("tasks")} />
        </div>
      )}
      {tab === "tasks" && (
        <Card title={t("Aufgaben")} icon={<KanbanSquare />} className="dc-prj-boardcard">
          <TaskBoard
            projectId={p.id}
            tasks={tasks}
            labels={labels}
            onChange={tasksChanged}
            onLabelsChange={(l) => setData((d) => (d ? { ...d, labels: l } : d))}
          />
        </Card>
      )}
      {tab === "notes" && <ProjectNotes projectId={p.id} initial={p.notes} />}
      {tab === "files" && <ResourcesCard projectId={p.id} resources={resources} onChange={(r) => setData({ ...data, resources: r })} />}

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
        title={t("Projekt löschen?")}
        message={t("„{name}“ wird mit allen Aufgaben, Meilensteinen, Notizen und Einträgen gelöscht. Deine Dateien und Ordner bleiben unangetastet. Tipp: Archivieren behält alles.", { name: p.name })}
        onConfirm={async () => {
          try {
            await api.projectDelete(p.id);
            toast.success(t("Projekt gelöscht"));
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

// ── Als Nächstes: laufende und bald fällige Aufgaben ─────────

function NextUpCard({ tasks, onOpenTasks }: { tasks: ProjectTask[]; onOpenTasks: () => void }) {
  const open = tasks.filter((task) => task.status !== "done");
  const rank = (task: ProjectTask) => (task.status === "doing" ? 0 : 1);
  const next = [...open]
    .sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.position - b.position)
    .slice(0, 6);
  return (
    <Card
      title={t("Als Nächstes")}
      icon={<CalendarClock />}
      action={
        <button className="dc-linkbtn" onClick={onOpenTasks}>
          {t("Zum Board")}{" "}<ArrowRight />
        </button>
      }
    >
      {next.length === 0 ? (
        <p className="dc-muted">{tasks.length ? t("Alles erledigt – stark!") : t("Noch keine Aufgaben. Lege sie im Tab „Aufgaben“ an.")}</p>
      ) : (
        <ul className="dc-prj-next">
          {next.map((task) => {
            const Icon = COLUMN_INFO[task.status].icon;
            const state = task.dueDate ? dueState(task.dueDate) : null;
            return (
              <li key={task.id} className={`is-col-${task.status}`}>
                <Icon aria-hidden />
                <span>{task.title}</span>
                {task.dueDate && <small className={`dc-task__due is-${state}`}>{dueText(task.dueDate)}</small>}
              </li>
            );
          })}
        </ul>
      )}
      {open.length > next.length && <p className="dc-prj-next__more">{t("+ {value} weitere offene Aufgaben", { value: open.length - next.length })}</p>}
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
    const path = await openDialog({ title: t("Projektordner wählen"), directory: true, multiple: false });
    if (typeof path === "string") await add("folder", path);
  };
  const pickFile = async () => {
    const path = await openDialog({ title: t("Datei wählen"), multiple: false });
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
    <Card title={t("Ordner, Dateien & Links")} icon={<Link2 />}>
      {resources.length === 0 ? (
        <p className="dc-muted dc-prj-res__empty">{t("Lege Projektordner, wichtige Dateien und Links ab – dann öffnest du alles mit einem Klick.")}</p>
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
                <button className="dc-iconbtn" title={t("Entfernen (die Datei selbst bleibt erhalten)")} onClick={() => void remove(r)}>
                  <X />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="dc-prj-res__add">
        <Button size="sm" variant="secondary" icon={<FolderOpen />} onClick={() => void pickFolder()} disabled={!isTauri()}>
          {t("Ordner")}</Button>
        <Button size="sm" variant="secondary" icon={<File />} onClick={() => void pickFile()} disabled={!isTauri()}>
          {t("Datei")}</Button>
      </div>
      <form
        className="dc-prj-res__url"
        onSubmit={async (e) => {
          e.preventDefault();
          if (url.trim() && (await add("url", url.trim()))) setUrl("");
        }}
      >
        <input className="dc-input" placeholder={t("https://… oder steam://…")} value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button size="sm" type="submit" variant="secondary" icon={<Plus />} disabled={!url.trim()}>
          {t("Link")}</Button>
      </form>
      <p className="dc-prj-res__hint">{t("Programme und Skripte werden aus Sicherheitsgründen nicht gestartet, sondern im Explorer gezeigt.")}</p>
    </Card>
  );
}
