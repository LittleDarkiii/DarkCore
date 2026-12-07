import { useNavigate } from "react-router-dom";
import { Gamepad2, Play, Plus } from "lucide-react";
import { Button, EmptyState } from "../../../components/ui";
import { formatRelative } from "../../../lib/format";
import { useGames } from "../../../lib/store/games";
import { GameCover } from "../../games/GameCover";
import type { WidgetProps } from "./registry";
import { t } from "../../../lib/i18n";

/** Die zuletzt über DARKCORE gestarteten Spiele. */
export function RecentGamesWidget({ options }: WidgetProps) {
  const max = Number(options.count) || 5;
  const navigate = useNavigate();
  const { games, launch } = useGames();
  const recent = games
    .filter((g) => g.lastPlayedAt)
    .sort((a, b) => b.lastPlayedAt!.localeCompare(a.lastPlayedAt!))
    .slice(0, max);

  if (!recent.length) {
    return (
      <EmptyState
        icon={<Gamepad2 />}
        title={games.length ? t("Noch kein Spiel gestartet") : t("Noch keine Spiele")}
        text={
          games.length
            ? t("Starte ein Spiel über DARKCORE – es erscheint dann hier.")
            : t("Füge deine Spiele in My Games hinzu und starte sie direkt aus DARKCORE.")
        }
        action={
          <Button size="sm" icon={games.length ? <Gamepad2 /> : <Plus />} onClick={() => navigate("/games")}>
            {games.length ? t("Zur Bibliothek") : t("Spiel hinzufügen")}
          </Button>
        }
      />
    );
  }

  return (
    <div className="dc-recent" style={{ gridTemplateColumns: `repeat(${max}, minmax(0, 1fr))` }}>
      {recent.map((g) => (
        <div key={g.id} className="dc-recent__item" onClick={() => navigate(`/games/${g.id}`)}>
          <GameCover name={g.name} coverPath={g.coverPath} />
          <div className="dc-recent__shade">
            <span className="dc-recent__name">{g.name}</span>
            <span className="dc-recent__time">{formatRelative(g.lastPlayedAt)}</span>
          </div>
          {g.exeExists && (
            <button
              className="dc-recent__play"
              title={t("{name} spielen", { name: g.name })}
              onClick={(e) => {
                e.stopPropagation();
                void launch(g.id);
              }}
            >
              <Play />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
