// Dashboard-Widget „Aktive Projekte“: laufende Projekte mit Fortschritt und nächster Fälligkeit.
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, FolderKanban, Plus } from "lucide-react";
import { Button, EmptyState } from "../../../components/ui";
import { useProjects } from "../../../lib/store/projects";
import { ProjectCard } from "../../projects/ProjectsPage";
import "../../projects/projects.css";
import type { WidgetProps } from "./registry";
import { t } from "../../../lib/i18n";


export function ProjectsWidget({ options }: WidgetProps) {
  const MAX_SHOWN = Number(options.count) || 4;
  const navigate = useNavigate();
  const { projects, loaded, load } = useProjects();

  useEffect(() => {
    void load();
  }, [load]);

  const active = projects.filter((p) => p.status === "active" && !p.archived);
  if (!loaded) return null;
  if (active.length === 0) {
    return (
      <EmptyState
        compact
        icon={<FolderKanban />}
        title={t("Keine aktiven Projekte")}
        text={t("Mods, Videos, eigene Spiele – mit Aufgaben, Notizen und Ordnern an einem Ort.")}
        action={
          <Button size="sm" icon={<Plus />} onClick={() => navigate("/projects")}>
            {t("Projekte öffnen")}</Button>
        }
      />
    );
  }

  return (
    <div className="dc-prj-widget">
      {active.slice(0, MAX_SHOWN).map((p) => (
        <ProjectCard key={p.id} project={p} compact onOpen={() => navigate(`/projects/${p.id}`)} />
      ))}
      <button className="dc-prj-widget__more" onClick={() => navigate("/projects")}>
        {active.length > MAX_SHOWN ? t("Alle {length} aktiven Projekte", { length: active.length }) : t("Alle Projekte")} <ArrowRight />
      </button>
    </div>
  );
}
