// Spielprofil → „Projekte“: Projekte, die mit diesem Spiel verknüpft sind.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FolderKanban, Plus } from "lucide-react";
import { Button, Card } from "../../components/ui";
import { api, isTauri } from "../../lib/api";
import { useProjects } from "../../lib/store/projects";
import type { Game, ProjectSummary } from "../../lib/types";
import { ProjectDialog } from "./ProjectDialog";
import { ProjectCard } from "./ProjectsPage";
import "./projects.css";
import { t } from "../../lib/i18n";

export function GameProjectsCard({ game }: { game: Game }) {
  const navigate = useNavigate();
  const reloadList = useProjects((s) => s.load);
  const [items, setItems] = useState<ProjectSummary[] | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isTauri()) return setItems([]);
    api.projectsForGame(game.id).then((l) => setItems(l.filter((p) => !p.archived))).catch(() => setItems([]));
  }, [game.id]);

  return (
    <Card
      title={t("Projekte")}
      icon={<FolderKanban />}
      className="dc-profile-grid__wide"
      action={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setCreating(true)}>
          {t("Projekt anlegen")}</Button>
      }
    >
      {items && items.length === 0 ? (
        <p className="dc-muted dc-prj-gamecard__empty">{t("Noch kein Projekt zu {name} – zum Beispiel eine Mod, ein Video oder eine Map.", { name: game.name })}</p>
      ) : (
        <div className="dc-prj-gamecard">
          {(items ?? []).map((p) => (
            <ProjectCard key={p.id} project={p} compact onOpen={() => navigate(`/projects/${p.id}`)} />
          ))}
        </div>
      )}
      <ProjectDialog
        open={creating}
        project={null}
        presetGameId={game.id}
        onClose={() => setCreating(false)}
        onSaved={(p) => {
          void reloadList();
          navigate(`/projects/${p.id}`);
        }}
      />
    </Card>
  );
}
